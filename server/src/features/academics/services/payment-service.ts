import type { Request } from "express";
import type { z } from "zod";

import { type bankPaymentSchema, type cashPaymentSchema, referenceKey } from "@portal/shared/academics/payments";
import { periodLabel } from "@portal/shared/academics/terms";
import { validateStudentDocument } from "@portal/shared/files/student-documents";
import { dayToDate } from "@portal/shared/sales/dates";

import type { Prisma } from "@/generated/prisma/client";
import { NotificationType } from "@/generated/prisma/enums";
import { badRequest } from "@/http/errors";
import { activeAdminIds } from "@/features/sales/services/lead-notifications";
import { prisma } from "@/lib/prisma";
import { detectType } from "@/lib/storage/detect-type";
import { extractUploadedFiles } from "@/lib/storage/extract-files";
import { deleteStoredUploads, storeUpload } from "@/lib/storage/stored-uploads";

import { lockChallan, refreshChallanStatus } from "../lib/challans";
import { conflictError, notFoundError } from "../lib/http";
import { getSelfStudent } from "../lib/self";

/**
 * Payments towards fee challans. A student reports a bank payment with its
 * receipt and an admin approves or rejects it; an admin records cash
 * directly. Every change locks the challan first, so two people can't act
 * on it at once.
 */

const rs = (amount: number) => `Rs. ${amount.toLocaleString("en-PK")}`;

/** Locks the challan and checks a payment of what's due can be added. */
async function openForPayment(tx: Prisma.TransactionClient, challanId: number, amount: number) {
  const challan = await lockChallan(tx, challanId);
  if (!challan) throw notFoundError("Challan not found.");
  if (challan.status === "PAID") throw badRequest("This challan is already paid.");
  if (challan.status === "PENDING_APPROVAL") throw badRequest("A payment for this challan is already awaiting approval.");
  if (challan.due !== amount) {
    throw conflictError(`The amount due is now ${rs(challan.due)}. Reload the page and check it before continuing.`);
  }
  return challan;
}

/** The receipt sent with a payment: an image or PDF, judged by its contents. */
async function readReceipt(req: Request) {
  const [file] = extractUploadedFiles(req, "receipt");
  if (!file) {
    throw badRequest("Add a photo of the receipt", { receipt: ["Add a photo of the receipt"] });
  }
  const mimeType = await detectType(file);
  const problem = validateStudentDocument({ name: file.name, size: file.size, type: mimeType }, "OTHER");
  if (problem) {
    throw badRequest(problem.message, { receipt: [problem.message] });
  }
  return { file, mimeType };
}

/** The student reports paying a challan; every admin is told, and one of them checks it. */
export async function submitPayment(userId: string, challanId: number, input: z.infer<typeof bankPaymentSchema>, req: Request) {
  const student = await getSelfStudent(userId);
  const challan = await prisma.challan.findFirst({ where: { id: challanId, studentId: student.id }, select: { registration: { select: { semester: true, year: true } } } });
  if (!challan) throw notFoundError("Challan not found.");
  const { file, mimeType } = await readReceipt(req);
  const admins = await activeAdminIds();
  const receipt = await storeUpload("payment-receipts", file, mimeType);
  try {
    await prisma.$transaction(async (tx) => {
      await openForPayment(tx, challanId, input.amount);
      await tx.payment.create({
        data: {
          challanId,
          amount: input.amount,
          method: "BANK",
          reference: input.reference || null,
          referenceKey: referenceKey(input.reference) || null,
          ...receipt,
        },
      });
      await refreshChallanStatus(tx, challanId);
      await tx.notification.createMany({
        data: admins.map((recipientId) => ({
          recipientId,
          type: NotificationType.FEE_UPDATE,
          title: "Fee payment awaiting approval",
          message: `${student.name} (${student.rollNo}) sent a receipt for ${rs(input.amount)}, ${periodLabel(challan.registration)}.`,
          link: `/admin/students/${student.id}?tab=fees`,
        })),
      });
    });
  } catch (error) {
    await deleteStoredUploads([receipt.storageKey]);
    throw error;
  }
}

/** An admin takes cash at the office: paid straight away. */
export async function recordCash(adminName: string, challanId: number, input: z.infer<typeof cashPaymentSchema>) {
  await prisma.$transaction(async (tx) => {
    await openForPayment(tx, challanId, input.amount);
    await tx.payment.create({
      data: {
        challanId,
        amount: input.amount,
        method: "CASH",
        reference: input.reference || null,
        referenceKey: referenceKey(input.reference) || null,
        paidOn: dayToDate(input.paidOn),
        status: "APPROVED",
        decidedByName: adminName,
        decidedAt: new Date(),
      },
    });
    await refreshChallanStatus(tx, challanId);
    await notifyStudent(tx, challanId, "Fee payment received", (period) => `Your cash payment of ${rs(input.amount)} for ${period} was recorded.`);
  });
}

/** Approves a reported payment, or rejects it when there's a reason. Decided once only. */
export async function decidePayment(adminName: string, paymentId: string, rejectReason: string | null) {
  await prisma.$transaction(async (tx) => {
    const found = await tx.payment.findUnique({ where: { id: paymentId }, select: { challanId: true } });
    if (!found) throw notFoundError("Payment not found.");
    await lockChallan(tx, found.challanId);
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (payment.status !== "PENDING") {
      throw badRequest(
        `This payment was already ${payment.status === "APPROVED" ? "approved" : "rejected"}${payment.decidedByName ? ` by ${payment.decidedByName}` : ""}.`,
      );
    }
    await tx.payment.update({
      where: { id: paymentId },
      data: { status: rejectReason ? "REJECTED" : "APPROVED", rejectReason, decidedByName: adminName, decidedAt: new Date() },
    });
    const due = await refreshChallanStatus(tx, found.challanId);
    await (rejectReason
      ? notifyStudent(tx, found.challanId, "Fee payment rejected", (period) => `Your payment of ${rs(payment.amount)} for ${period} was rejected: ${rejectReason}`)
      : notifyStudent(
          tx,
          found.challanId,
          "Fee payment approved",
          (period) => `Your payment of ${rs(payment.amount)} for ${period} was approved.${due > 0 ? ` ${rs(due)} is still due.` : ""}`,
        ));
  });
}

async function notifyStudent(tx: Prisma.TransactionClient, challanId: number, title: string, message: (period: string) => string) {
  const { student, registration } = await tx.challan.findUniqueOrThrow({
    where: { id: challanId },
    select: { student: { select: { userId: true } }, registration: { select: { semester: true, year: true } } },
  });
  if (student.userId) {
    await tx.notification.create({
      data: { recipientId: student.userId, type: NotificationType.FEE_UPDATE, title, message: message(periodLabel(registration)), link: "/fee-challan" },
    });
  }
}

/** A payment's receipt: any for an admin, only their own for a student. */
export async function getReceipt(paymentId: string, studentUserId?: string) {
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, ...(studentUserId ? { challan: { student: { userId: studentUserId } } } : {}) },
    select: { storageKey: true, fileName: true, mimeType: true, size: true },
  });
  if (!payment?.storageKey) throw notFoundError("Receipt not found.");
  return { storageKey: payment.storageKey, fileName: payment.fileName!, mimeType: payment.mimeType!, size: payment.size! };
}

/** What pages show of a payment; the storage key stays on the server. */
export const paymentSelect = {
  id: true,
  amount: true,
  method: true,
  reference: true,
  paidOn: true,
  status: true,
  fileName: true,
  mimeType: true,
  size: true,
  rejectReason: true,
  decidedAt: true,
  createdAt: true,
} satisfies Prisma.PaymentSelect;

/** Other payments with the same transaction number, by its key. A rejected one sent again for the same challan is expected. */
export async function findReusedReferences(payments: { id: string; challanId: number; referenceKey: string | null }[]) {
  const keys = [...new Set(payments.flatMap((p) => p.referenceKey ?? []))];
  const matches = keys.length
    ? await prisma.payment.findMany({
        where: { referenceKey: { in: keys } },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          challanId: true,
          referenceKey: true,
          status: true,
          amount: true,
          paidOn: true,
          createdAt: true,
          challan: {
            select: {
              registration: { select: { semester: true, year: true } },
              student: { select: { id: true, name: true, rollNo: true } },
            },
          },
        },
      })
    : [];
  return new Map(
    payments.map((p) => [
      p.id,
      matches
        .filter((m) => m.referenceKey === p.referenceKey && m.id !== p.id && !(m.challanId === p.challanId && m.status === "REJECTED"))
        .map(({ id, status, amount, paidOn, createdAt, challan }) => ({ id, status, amount, paidOn, createdAt, ...challan })),
    ]),
  );
}
