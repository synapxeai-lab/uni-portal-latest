import { Router, type RequestHandler } from "express";
import multer from "multer";

import { MAX_CERTIFICATES, MAX_STUDENT_DOCUMENT_BYTES } from "@portal/shared/files/student-documents";
import { ADMISSION_TOKEN_HEADER } from "@portal/shared/sales/leads";

import { done } from "@/features/academics/lib/http";
import { HttpError } from "@/http/errors";
import { rateLimit } from "@/http/rate-limit";
import { invalidateSales } from "@/lib/cache/tags";

import { type AdmissionFormByToken, describeForm, findByToken, submitForm } from "./services/admission-service";

/**
 * The parent's admission form. The only routes besides signing in that work
 * without a login: the private link's token, sent in a header, is the key.
 * Mounted at /api/admission.
 */
export const admissionRouter = Router();

const MINUTES = 60_000;
admissionRouter.use(rateLimit({ max: 120, windowMs: 10 * MINUTES }), (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

/** Checks the link before anything else, so nobody without one can upload. */
const requireLink: RequestHandler = async (req, res, next) => {
  res.locals.form = await findByToken(req.get(ADMISSION_TOKEN_HEADER));
  next();
};
const formOf = (res: { locals: Record<string, unknown> }) => res.locals.form as AdmissionFormByToken;

/** A closed form is refused before its files are read. */
const requireOpen: RequestHandler = (_req, res, next) => {
  const { status } = formOf(res);
  next(status === "OPEN" || status === "RETURNED" ? undefined : new HttpError(409, "This form has already been submitted.", "CONFLICT"));
};

const upload = multer({
  storage: multer.memoryStorage(),
  // The three images and the certificates.
  limits: { fileSize: MAX_STUDENT_DOCUMENT_BYTES, files: 3 + MAX_CERTIFICATES, fields: 40, fieldSize: 10_000 },
}).any();

admissionRouter.get("/", requireLink, async (_req, res) => {
  res.json(await describeForm(formOf(res)));
});

admissionRouter.post("/", rateLimit({ max: 30, windowMs: 10 * MINUTES }), requireLink, requireOpen, upload, async (req, res) => {
  await submitForm(formOf(res), req);
  invalidateSales();
  done(res, { message: "Form submitted." }, 201);
});
