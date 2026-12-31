import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

import { applyDiscount, courseTotalFee } from "./fee";

type ChargedCourse = {
  id: number;
  fee: number;
  discountRate: number;
  departmentId: number;
  extraFees: { amount: number }[];
  department: { discountRate: number; courses: { id: number }[] };
};

/**
 * The fee for a set of registered courses. Courses are grouped by diploma:
 * registering every course of a discounted diploma applies the diploma's
 * discount to its whole fee; otherwise each course is charged its own fee
 * less its own discount.
 */
export function feeForCourses(courses: ChargedCourse[]): number {
  const byDiploma = new Map<number, ChargedCourse[]>();
  for (const course of courses) {
    byDiploma.set(course.departmentId, [...(byDiploma.get(course.departmentId) ?? []), course]);
  }
  let total = 0;
  for (const taken of byDiploma.values()) {
    const { department } = taken[0];
    const takenIds = new Set(taken.map((c) => c.id));
    const wholeDiploma = department.courses.every((c) => takenIds.has(c.id));
    total +=
      wholeDiploma && department.discountRate > 0
        ? applyDiscount(
            taken.reduce((sum, c) => sum + courseTotalFee(c), 0),
            department.discountRate,
          )
        : taken.reduce((sum, c) => sum + applyDiscount(courseTotalFee(c), c.discountRate), 0);
  }
  return total;
}

interface Payable {
  amount: number;
  payments: { amount: number; status: string }[];
}
export const paidOf = ({ payments }: Pick<Payable, "payments">) =>
  payments.filter((p) => p.status === "APPROVED").reduce((sum, p) => sum + p.amount, 0);
/** What's left to pay once approved payments are taken off. */
export const dueOf = (challan: Payable) => Math.max(0, challan.amount - paidOf(challan));

/** The receipts stored for some challans, to delete along with them. */
export async function receiptKeys(challan: Prisma.ChallanWhereInput): Promise<string[]> {
  const payments = await prisma.payment.findMany({ where: { challan, storageKey: { not: null } }, select: { storageKey: true } });
  return payments.map((p) => p.storageKey!);
}

/** The challan, held until the transaction ends so nobody else can change it or its payments. */
export async function lockChallan(tx: Prisma.TransactionClient, id: number) {
  await tx.$queryRaw`SELECT 1 FROM "Challan" WHERE "id" = ${id} FOR UPDATE`;
  const challan = await tx.challan.findUnique({
    where: { id },
    include: { payments: { select: { amount: true, status: true, storageKey: true } } },
  });
  return challan && { ...challan, due: dueOf(challan) };
}

/** Sets a locked challan's status from its amount and payments; returns what's due. */
export async function refreshChallanStatus(tx: Prisma.TransactionClient, id: number): Promise<number> {
  const { amount, payments } = await tx.challan.findUniqueOrThrow({
    where: { id },
    select: { amount: true, payments: { select: { amount: true, status: true } } },
  });
  const due = dueOf({ amount, payments });
  const status = payments.some((p) => p.status === "PENDING") ? "PENDING_APPROVAL" : due === 0 ? "PAID" : "UNPAID";
  await tx.challan.update({ where: { id }, data: { status } });
  return due;
}

/**
 * Recomputes a student's challan for one registration period from the fees of
 * the courses they're registered for. It never goes below what's been paid;
 * when it goes up after a payment, only the difference is due. Nothing to pay
 * means no challan, unless a payment was made or awaits approval.
 */
export async function syncChallan(studentId: number, registrationId: number): Promise<void> {
  const enrollments = await prisma.enrollment.findMany({
    where: { studentId, registrationId },
    include: {
      course: {
        include: {
          extraFees: true,
          department: { select: { discountRate: true, courses: { select: { id: true } } } },
        },
      },
    },
  });
  const amount = feeForCourses(enrollments.map((e) => e.course));
  const existing = await prisma.challan.findUnique({
    where: { studentId_registrationId: { studentId, registrationId } },
  });

  if (existing) {
    if (existing.amount === amount) {
      return;
    }
    const receipts = await prisma.$transaction(async (tx) => {
      const challan = await lockChallan(tx, existing.id);
      if (!challan) return [];
      if (amount === 0 && challan.payments.every((p) => p.status === "REJECTED")) {
        await tx.challan.delete({ where: { id: challan.id } });
        return challan.payments.flatMap((p) => p.storageKey ?? []);
      }
      const next = Math.max(amount, paidOf(challan));
      if (next > 0 && next !== challan.amount) {
        await tx.challan.update({ where: { id: challan.id }, data: { amount: next } });
        await refreshChallanStatus(tx, challan.id);
      }
      return [];
    });
    await deleteStoredUploads(receipts);
  } else if (amount > 0) {
    await prisma.challan.create({
      data: { studentId, registrationId, amount },
    });
  }
}

/** Every registration period the student has courses in gets an up-to-date challan. */
export async function syncChallansForStudent(studentId: number): Promise<void> {
  const rows = await prisma.enrollment.findMany({
    where: { studentId },
    select: { registrationId: true },
    distinct: ["registrationId"],
  });
  for (const { registrationId } of rows) {
    await syncChallan(studentId, registrationId);
  }
}

/** Every student with courses: used by the admin challans list (catches fee edits). */
export async function syncAllChallans(): Promise<void> {
  const pairs = await prisma.enrollment.findMany({
    select: { studentId: true, registrationId: true },
    distinct: ["studentId", "registrationId"],
  });
  for (const { studentId, registrationId } of pairs) {
    await syncChallan(studentId, registrationId);
  }
}
