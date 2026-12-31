import { createHash, randomBytes } from "node:crypto";

import type { Request } from "express";
import { z } from "zod";

import type { SessionUser } from "@portal/shared/auth";
import { ADMISSION_LINK_DAYS, LEAD_STAGE_LABELS } from "@portal/shared/sales/leads";

import { conflictError, notFoundError, parseInputAsync } from "@/features/academics/lib/http";
import { listCategories } from "@/features/academics/lib/programme-categories";
import { syncEnrolledSection } from "@/features/academics/lib/section-sync";
import { assertStudentUnique, createStudentSchema, insertStudent } from "@/features/academics/services/people-service";
import {
  assertCnicImages,
  documentSelect,
  documentsToDropFrom,
  parseDocumentChanges,
  withStoredDocuments,
} from "@/features/academics/services/student-document-service";
import { Prisma } from "@/generated/prisma/client";
import { AdmissionFormStatus, LeadActivityType } from "@/generated/prisma/enums";
import { HttpError } from "@/http/errors";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

import { activeAdminIds, notifyLead } from "./lead-notifications";
import { loadEditableLead, today } from "./lead-service";

/**
 * Admission by private link: staff create a link for a lead, the parent fills
 * in the student's details and documents without signing in, and an admin
 * admits the student or sends the form back for corrections.
 */

const hashOf = (token: string) => createHash("sha256").update(token).digest("hex");
const linkExpiry = () => new Date(Date.now() + ADMISSION_LINK_DAYS * 86_400_000);
const { OPEN, SUBMITTED, RETURNED, APPROVED, CANCELLED } = AdmissionFormStatus;

// ---- Staff ----------------------------------------------------------------------------

/**
 * A new link for the lead's form; any earlier one stops working. The token is
 * returned once and never stored.
 */
export async function createLink(leadId: number, user: SessionUser) {
  const lead = await loadEditableLead(leadId, user);
  const form = lead.admissionForm;
  if (lead.stage === "ADMITTED" || form?.status === APPROVED) {
    throw conflictError("This lead is already admitted.");
  }
  if (lead.stage === "LOST") {
    throw conflictError("This lead is lost. Move it to another stage first.");
  }
  if (form?.status === SUBMITTED) {
    throw conflictError("The form has been submitted and is waiting for an admin's review.");
  }
  const token = randomBytes(32).toString("base64url");
  const link = { tokenHash: hashOf(token), expiresAt: linkExpiry() };
  await prisma.$transaction(async (tx) => {
    const moved = await tx.lead.updateMany({ where: { id: leadId, stage: lead.stage }, data: { stage: "FORM_SENT" } });
    if (moved.count === 0) {
      throw conflictError("This lead was just changed by someone else. Reload and try again.");
    }
    await tx.admissionForm.upsert({
      where: { leadId },
      create: { leadId, ...link },
      // Answers from an earlier round are kept, so the family doesn't start over.
      update: { ...link, status: form?.answers ? RETURNED : OPEN },
    });
    await tx.leadActivity.create({
      data: {
        leadId,
        type: LeadActivityType.FORM,
        ...(lead.stage === "FORM_SENT" ? {} : { fromStage: lead.stage, toStage: "FORM_SENT" as const }),
        text:
          lead.stage === "FORM_SENT"
            ? "New admission link created; the earlier one stopped working"
            : `Admission link created (${LEAD_STAGE_LABELS[lead.stage]} → ${LEAD_STAGE_LABELS.FORM_SENT})`,
        authorName: user.name ?? "",
      },
    });
  });
  return { token, expiresAt: link.expiresAt };
}

// ---- The parent's side ----------------------------------------------------------------

const answersSchema = createStudentSchema.omit({ rollNo: true, batch: true, section: true });

/** The form a link opens. The same message for every dead link: it reveals nothing about the lead. */
export async function findByToken(token: string | undefined) {
  const form = token
    ? await prisma.admissionForm.findUnique({
        where: { tokenHash: hashOf(token) },
        include: { lead: { select: { id: true, studentName: true, programme: true, ownerId: true } }, documents: true },
      })
    : null;
  if (form?.status === SUBMITTED || form?.status === APPROVED) {
    return form;
  }
  if (!form || form.status === CANCELLED || form.expiresAt < new Date()) {
    throw new HttpError(410, "This link is no longer valid. Ask the admissions office for a new one.", "LINK_INVALID");
  }
  return form;
}
export type AdmissionFormByToken = Awaited<ReturnType<typeof findByToken>>;

export async function describeForm(form: AdmissionFormByToken) {
  if (form.status === SUBMITTED || form.status === APPROVED) {
    return { submitted: true as const };
  }
  const programmes = (await listCategories()).map((c) => ({ key: c.key, label: c.label }));
  return {
    submitted: false as const,
    expiresAt: form.expiresAt,
    programmes,
    // Only what was typed into this form before, or the lead's name and programme.
    answers: form.answers ?? { name: form.lead.studentName, programme: form.lead.programme },
    correctionNote: form.status === RETURNED ? form.correctionNote : null,
    documents: form.documents.map(({ id, type, fileName }) => ({ id, type, fileName })),
  };
}

export async function submitForm(form: AdmissionFormByToken, req: Request) {
  if (form.status === SUBMITTED || form.status === APPROVED) {
    throw conflictError("This form has already been submitted.");
  }
  const answers = await parseInputAsync(answersSchema, req.body);
  const changes = await parseDocumentChanges(req);
  const dropped = documentsToDropFrom(form.documents, changes);
  assertCnicImages(changes, form.documents);

  await withStoredDocuments(changes.uploads, (rows) =>
    prisma.$transaction(async (tx) => {
      // The link may have been used, replaced or cancelled while the files uploaded.
      const taken = await tx.admissionForm.updateMany({
        where: { id: form.id, tokenHash: form.tokenHash, status: { in: [OPEN, RETURNED] } },
        data: { status: SUBMITTED, submittedAt: new Date(), correctionNote: null, answers: { ...answers, dob: answers.dob.toISOString().slice(0, 10) } },
      });
      if (taken.count === 0) {
        throw conflictError("This form has already been submitted or its link was replaced.");
      }
      await tx.admissionDocument.deleteMany({ where: { id: { in: dropped.map((d) => d.id) } } });
      await tx.admissionDocument.createMany({ data: rows.map((row) => ({ ...row, formId: form.id })) });
      await tx.lead.update({
        where: { id: form.lead.id },
        data: { activities: { create: { type: LeadActivityType.FORM, text: "Admission form submitted", authorName: "Student / parent" } } },
      });
    }),
  );
  await deleteStoredUploads(dropped.map((d) => d.storageKey));

  const message = `The admission form for ${form.lead.studentName} is ready for review.`;
  const admins = await activeAdminIds();
  await notifyLead(admins, "Admission form submitted", message, undefined, `/sales/admissions/${form.lead.id}`);
  await notifyLead([form.lead.ownerId].filter((id) => id && !admins.includes(id)), "Admission form submitted", message, form.lead.id);
}

// ---- Admin review ---------------------------------------------------------------------

export async function listAdmissions() {
  const forms = await prisma.admissionForm.findMany({
    where: { status: { in: [SUBMITTED, RETURNED] } },
    select: {
      status: true,
      submittedAt: true,
      correctionNote: true,
      lead: { select: { id: true, studentName: true, phone: true, programme: true, owner: { select: { name: true } } } },
      _count: { select: { documents: true } },
    },
    orderBy: { submittedAt: "asc" },
    take: 200,
  });
  return forms.map(({ _count, ...form }) => ({ ...form, documents: _count.documents }));
}

export async function getAdmission(leadId: number) {
  const form = await prisma.admissionForm.findUnique({
    where: { leadId },
    select: {
      status: true,
      submittedAt: true,
      correctionNote: true,
      answers: true,
      documents: { select: documentSelect, orderBy: { createdAt: "asc" } },
      lead: { select: { id: true, studentName: true, phone: true, stage: true, studentId: true, owner: { select: { name: true } } } },
    },
  });
  if (!form) {
    throw notFoundError("This lead has no admission form.");
  }
  // Shown to the admin only; the parent's page never says a record exists.
  const answers = form.answers as { cnic?: string; email?: string } | null;
  const matches = answers
    ? await prisma.student.findMany({
        where: { OR: [{ cnic: answers.cnic }, { email: { equals: answers.email, mode: "insensitive" } }] },
        select: { id: true, name: true, rollNo: true },
      })
    : [];
  return { ...form, matches };
}

export async function getAdmissionDocument(leadId: number, documentId: string) {
  const document = await prisma.admissionDocument.findFirst({ where: { id: documentId, form: { leadId } } });
  if (!document) {
    throw notFoundError("Document not found.");
  }
  return document;
}

export const returnSchema = z.object({ note: z.string().trim().min(3, "Say what needs correcting").max(1000, "Note is too long") });

/** Sends the form back: the family's link works again, with their answers and the note. */
export async function returnForm(leadId: number, note: string, user: SessionUser) {
  const updated = await prisma.admissionForm.updateMany({
    where: { leadId, status: SUBMITTED },
    data: { status: RETURNED, correctionNote: note, expiresAt: linkExpiry() },
  });
  if (updated.count === 0) {
    throw conflictError("This form isn't waiting for review any more.");
  }
  const lead = await prisma.lead.update({
    where: { id: leadId },
    data: { activities: { create: { type: LeadActivityType.FORM, text: `Form sent back: ${note}`, authorName: user.name ?? "" } } },
    select: { ownerId: true, studentName: true },
  });
  await notifyLead([lead.ownerId], "Admission form sent back", `${lead.studentName}: ${note}`, leadId);
}

/**
 * Admits the student: their record, login and documents, the form and the
 * lead all change together, so approving twice can't create two students.
 */
export async function approveForm(leadId: number, input: z.output<typeof createStudentSchema>, user: SessionUser) {
  await assertStudentUnique({ email: input.email, cnic: input.cnic, rollNo: input.rollNo });
  const { student, login, ownerId } = await prisma.$transaction(
    async (tx) => {
      const claimed = await tx.admissionForm.updateMany({
        where: { leadId, status: SUBMITTED },
        data: { status: APPROVED, answers: Prisma.DbNull, correctionNote: null },
      });
      if (claimed.count === 0) {
        throw conflictError("This form isn't waiting for review any more.");
      }
      const documents = await tx.admissionDocument.findMany({ where: { form: { leadId } } });
      // The files stay where they are; only the record that points at them changes.
      await tx.admissionDocument.deleteMany({ where: { form: { leadId } } });
      const { student, login } = await insertStudent(
        tx,
        input,
        documents.map(({ type, storageKey, fileName, mimeType, size, createdAt }) => ({ type, storageKey, fileName, mimeType, size, createdAt })),
      );
      const lead = await tx.lead.update({
        where: { id: leadId },
        data: {
          stage: "ADMITTED",
          admittedOn: today(),
          studentId: student.id,
          programme: input.programme,
          nextFollowUpOn: null,
          activities: {
            create: {
              type: LeadActivityType.STAGE,
              fromStage: "FORM_SENT",
              toStage: "ADMITTED",
              text: `Admitted as ${student.rollNo}, Batch ${student.batch}, Section ${student.section}`,
              authorName: user.name ?? "",
            },
          },
        },
        select: { ownerId: true },
      });
      return { student, login, ownerId: lead.ownerId };
    },
    // Hashing the new login's password takes a moment.
    { timeout: 20_000 },
  );
  await syncEnrolledSection(student.id);
  await notifyLead([ownerId].filter((id) => id !== user.id), "Lead admitted", `${student.name} has been admitted.`, leadId);
  return { studentId: student.id, login };
}
