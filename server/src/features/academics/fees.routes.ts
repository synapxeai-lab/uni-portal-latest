import { type Request, type Response, Router } from "express";
import { z } from "zod";

import { bankPaymentSchema, cashPaymentSchema, rejectPaymentSchema } from "@portal/shared/academics/payments";

import { sendStoredFile } from "@/http/stored-file";
import { multipart } from "@/http/upload";
import { parseInput, parseParams } from "@/http/validate";
import { cached } from "@/lib/cache/tagged-cache";
import { CacheTags, CacheTtl, invalidateUniversity } from "@/lib/cache/tags";
import { dispositionFor, PERSONAL_FILE_CACHE_CONTROL, type StoredUpload } from "@/lib/storage/stored-uploads";
import { currentUser, requireAdmin, requireRole } from "@/middleware/auth";
import { UserRole } from "@/generated/prisma/enums";

import { done, intParam, intQuery, strQuery } from "./lib/http";
import * as fees from "./services/fee-service";
import * as payments from "./services/payment-service";

/** Fee challans (students report payments, admins approve or reject them) and teachers' pay. */
export const feesRouter = Router();

const read = <T>(key: string, load: () => Promise<T>) =>
  cached(key, { ttl: CacheTtl.LIVE, tags: [CacheTags.UNIVERSITY, CacheTags.SETTINGS] }, load);

const paymentParams = z.object({ paymentId: z.uuid("Invalid payment") });
/** Kept with each decision, so the record still names them if their login is deleted. */
const adminName = (req: Request) => currentUser(req).name ?? currentUser(req).email ?? "Administrator";
const sendReceipt = (req: Request, res: Response, receipt: StoredUpload) =>
  sendStoredFile(req, res, {
    storageKey: receipt.storageKey,
    contentType: receipt.mimeType,
    contentLength: receipt.size,
    cacheControl: PERSONAL_FILE_CACHE_CONTROL,
    contentDisposition: dispositionFor(receipt.fileName, req.query.download === "1"),
  });

// ---- Students --------------------------------------------------------------------------

feesRouter.get("/my/challans", requireRole(UserRole.STUDENT), async (req, res) => {
  const userId = currentUser(req).id;
  res.json(await read(`my-challans:${userId}`, () => fees.getMyChallans(userId)));
});

feesRouter.post("/my/challans/:id/pay", requireRole(UserRole.STUDENT), multipart, async (req, res) => {
  const id = intParam(req, "id", "challan ID");
  await payments.submitPayment(currentUser(req).id, id, parseInput(bankPaymentSchema, req.body), req);
  invalidateUniversity();
  done(res, { message: "Payment sent. You'll be notified once an administrator has checked it." });
});

feesRouter.get("/my/payments/:paymentId/receipt", requireRole(UserRole.STUDENT), async (req, res) => {
  const { paymentId } = parseParams(paymentParams, req.params, "Invalid payment.");
  await sendReceipt(req, res, await payments.getReceipt(paymentId, currentUser(req).id));
});

// ---- Admin -----------------------------------------------------------------------------

feesRouter.get("/challans", requireAdmin, async (req, res) => {
  const params = {
    status: strQuery(req, "status"),
    programme: strQuery(req, "programme"),
    search: strQuery(req, "search"),
    studentId: intQuery(req, "studentId"),
  };
  res.json(await read(`challans:${JSON.stringify(params)}`, () => fees.listChallans(params)));
});

feesRouter.get("/payments/:paymentId/receipt", requireAdmin, async (req, res) => {
  const { paymentId } = parseParams(paymentParams, req.params, "Invalid payment.");
  await sendReceipt(req, res, await payments.getReceipt(paymentId));
});

feesRouter.put("/payments/:paymentId/approve", requireAdmin, async (req, res) => {
  const { paymentId } = parseParams(paymentParams, req.params, "Invalid payment.");
  await payments.decidePayment(adminName(req), paymentId, null);
  invalidateUniversity();
  done(res, { message: "Payment approved. The student has been notified." });
});

feesRouter.put("/payments/:paymentId/reject", requireAdmin, async (req, res) => {
  const { paymentId } = parseParams(paymentParams, req.params, "Invalid payment.");
  const { reason } = parseInput(rejectPaymentSchema, req.body);
  await payments.decidePayment(adminName(req), paymentId, reason);
  invalidateUniversity();
  done(res, { message: "Payment rejected. The student has been notified." });
});

feesRouter.post("/challans/:id/cash", requireAdmin, async (req, res) => {
  const id = intParam(req, "id", "challan ID");
  await payments.recordCash(adminName(req), id, parseInput(cashPaymentSchema, req.body));
  invalidateUniversity();
  done(res, { message: "Cash payment recorded. The student has been notified." });
});

feesRouter.post("/challans/recalculate", requireAdmin, async (_req, res) => {
  await fees.recalculateAllChallans();
  invalidateUniversity();
  done(res, { message: "Every challan recalculated from current fees." });
});

feesRouter.get("/teachers-pay", requireAdmin, async (_req, res) => {
  res.json({ teachers: await read("teachers-pay", fees.teachersPay) });
});
