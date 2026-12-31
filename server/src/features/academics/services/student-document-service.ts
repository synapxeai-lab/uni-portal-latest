import type { Request } from "express";
import { z } from "zod";

import {
  CERTIFICATE_TYPES,
  type CertificateType,
  IDENTITY_DOCUMENT_TYPES,
  IDENTITY_FIELDS,
  type IdentityDocumentType,
  MAX_CERTIFICATES,
  type StudentDocumentType,
  validateStudentDocument,
} from "@portal/shared/files/student-documents";

import type { Prisma } from "@/generated/prisma/client";
import { badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";
import { detectType } from "@/lib/storage/detect-type";
import { extractUploadedFiles } from "@/lib/storage/extract-files";
import { deleteStoredUploads, storeUpload, type StoredUpload } from "@/lib/storage/stored-uploads";

import { notFoundError } from "../lib/http";

/**
 * A student's photo, CNIC images and certificates. They arrive in the same
 * request as the student form: files are checked first, stored next, and
 * their rows written in the student's own transaction.
 */

const jsonArray = <T extends z.ZodType>(item: T, message: string) =>
  z
    .string()
    .optional()
    .transform((raw, ctx) => {
      try {
        return raw ? (JSON.parse(raw) as unknown) : [];
      } catch {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
    })
    .pipe(z.array(item, { error: message }));

const documentFieldsSchema = z.object({
  certificateTypes: jsonArray(z.enum(CERTIFICATE_TYPES, { error: "Pick a type for each certificate" }), "Invalid certificate types"),
  removeDocumentIds: jsonArray(z.uuid("Invalid document"), "Invalid documents to remove"),
});

interface CheckedDocument {
  type: StudentDocumentType;
  file: File;
  mimeType: string;
}
export interface DocumentChanges {
  uploads: CheckedDocument[];
  removeIds: string[];
}

/** Reads and checks the documents sent with the student form; nothing is stored yet. */
export async function parseDocumentChanges(req: Request): Promise<DocumentChanges> {
  const parsed = documentFieldsSchema.safeParse({
    certificateTypes: req.body?.certificateTypes,
    removeDocumentIds: req.body?.removeDocumentIds,
  });
  if (!parsed.success) {
    throw badRequest(parsed.error.issues[0]?.message ?? "Invalid documents.");
  }
  const { certificateTypes, removeDocumentIds } = parsed.data;
  const certificates = extractUploadedFiles(req, "certificates");
  if (certificates.length !== certificateTypes.length) {
    // An empty file is dropped while reading the request, which also lands here.
    throw badRequest("Each certificate needs a type and a file that isn't empty.", {
      certificates: ["Each certificate needs a type and a file that isn't empty."],
    });
  }

  const incoming: { type: StudentDocumentType; field: string; file: File }[] = [
    ...IDENTITY_DOCUMENT_TYPES.flatMap((type) =>
      extractUploadedFiles(req, IDENTITY_FIELDS[type])
        .slice(0, 1)
        .map((file) => ({ type, field: IDENTITY_FIELDS[type], file })),
    ),
    ...certificates.map((file, i) => ({ type: certificateTypes[i] as CertificateType, field: "certificates", file })),
  ];

  const uploads: CheckedDocument[] = [];
  const fieldErrors: Record<string, string[]> = {};
  for (const { type, field, file } of incoming) {
    const mimeType = await detectType(file);
    const error = validateStudentDocument({ name: file.name, size: file.size, type: mimeType }, type);
    if (error) {
      (fieldErrors[field] ??= []).push(error.message);
    } else {
      uploads.push({ type, file, mimeType });
    }
  }
  const first = Object.values(fieldErrors)[0]?.[0];
  if (first) {
    throw badRequest(first, fieldErrors);
  }
  return { uploads, removeIds: [...new Set(removeDocumentIds)] };
}

/** A new student can't be added without both sides of their CNIC. */
export function assertCnicImages({ uploads }: DocumentChanges, existing: { type: StudentDocumentType }[] = []): void {
  const has = (type: IdentityDocumentType) => [...uploads, ...existing].some((d) => d.type === type);
  const fieldErrors: Record<string, string[]> = {};
  if (!has("CNIC_FRONT")) fieldErrors.cnicFront = ["CNIC front image is required"];
  if (!has("CNIC_BACK")) fieldErrors.cnicBack = ["CNIC back image is required"];
  const first = Object.values(fieldErrors)[0]?.[0];
  if (first) {
    throw badRequest(first, fieldErrors);
  }
}

export async function documentsToDrop(studentId: number, changes: DocumentChanges) {
  if (changes.uploads.length === 0 && changes.removeIds.length === 0) {
    return [];
  }
  return documentsToDropFrom(await prisma.studentDocument.findMany({ where: { studentId } }), changes);
}

/**
 * Checks the changes against the documents there already are. Returns the ones
 * to drop: those removed, plus images being replaced.
 */
export function documentsToDropFrom(
  existing: { id: string; type: StudentDocumentType; storageKey: string }[],
  { uploads, removeIds }: DocumentChanges,
) {
  const removed = existing.filter((d) => removeIds.includes(d.id));
  if (removed.length !== removeIds.length) {
    throw notFoundError("A document you removed no longer exists. Reload the page and try again.");
  }
  const replacedTypes = new Set<string>(uploads.map((u) => u.type).filter((t) => t in IDENTITY_FIELDS));
  if (removed.some((d) => (d.type === "CNIC_FRONT" || d.type === "CNIC_BACK") && !replacedTypes.has(d.type))) {
    throw badRequest("A CNIC image can be replaced but not removed.");
  }
  const dropped = existing.filter((d) => removeIds.includes(d.id) || replacedTypes.has(d.type));
  const isCertificate = (type: string) => !(type in IDENTITY_FIELDS);
  const certificates =
    existing.filter((d) => isCertificate(d.type) && !dropped.includes(d)).length + uploads.filter((u) => isCertificate(u.type)).length;
  if (certificates > MAX_CERTIFICATES) {
    throw badRequest(`A student can have at most ${MAX_CERTIFICATES} certificates.`, {
      certificates: [`A student can have at most ${MAX_CERTIFICATES} certificates.`],
    });
  }
  return dropped.map((d) => ({ id: d.id, storageKey: d.storageKey }));
}

/**
 * Stores the uploads, then runs `save` with their rows. When either fails, the
 * files stored so far are deleted again.
 */
export async function withStoredDocuments<T>(
  uploads: CheckedDocument[],
  save: (rows: (StoredUpload & { type: StudentDocumentType })[]) => Promise<T>,
): Promise<T> {
  const rows: (StoredUpload & { type: StudentDocumentType })[] = [];
  try {
    for (const { type, file, mimeType } of uploads) {
      rows.push({ type, ...(await storeUpload("student-documents", file, mimeType)) });
    }
    return await save(rows);
  } catch (error) {
    await deleteStoredUploads(rows.map((r) => r.storageKey));
    throw error;
  }
}

/** What the admin pages show; the storage key stays on the server. */
export const documentSelect = {
  id: true,
  type: true,
  fileName: true,
  mimeType: true,
  size: true,
  createdAt: true,
} satisfies Prisma.StudentDocumentSelect;

export async function getStudentDocument(studentId: number, documentId: string) {
  const document = await prisma.studentDocument.findFirst({ where: { id: documentId, studentId } });
  if (!document) {
    throw notFoundError("Document not found.");
  }
  return document;
}
