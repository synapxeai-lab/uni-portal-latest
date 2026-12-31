import { contentTypeForFileName, MAX_ASSESSMENT_FILES } from "@portal/shared/files/assessment-files";
import { validateFileBatch } from "@portal/shared/files/validation";

import type { Prisma } from "@/generated/prisma/client";
import { AssignmentStatus } from "@/generated/prisma/enums";
import { badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";
import { FileValidationBatchError } from "@/lib/storage/file-service";
import { deleteStoredUploads, storeUpload, type StoredUpload } from "@/lib/storage/stored-uploads";

import { notFoundError } from "../lib/http";
import { loadAssessment, type Viewer } from "./marks-service";

/**
 * Files kept with a marks item, for work done on paper: the assessment's own
 * (question paper, answer key) and each student's checked paper. The
 * offering's teacher and admins manage them all; a student can only open
 * their own paper.
 */

/** Attaches files to the assessment, or to one student's marks in it. */
export async function addAssessmentFiles(viewer: Viewer, assessmentId: number, enrollmentId: number | null, files: File[]) {
  const { category } = await loadAssessment(viewer, assessmentId);
  if (enrollmentId !== null) {
    const enrollment = await prisma.enrollment.findFirst({
      where: { id: enrollmentId, courseId: category.courseId, sectionId: category.sectionId },
      select: { id: true },
    });
    if (!enrollment) throw notFoundError("This student isn't registered in this course section.");
  }
  if (files.length === 0) throw badRequest("Choose a file that isn't empty.");

  const errors = validateFileBatch(files);
  const checked = files.map((file) => ({ file, mimeType: contentTypeForFileName(file.name) }));
  for (const { file, mimeType } of checked) {
    if (!mimeType && !errors.some((e) => e.fileName === file.name)) {
      errors.push({ fileName: file.name, message: `"${file.name}" isn't a supported file type.` });
    }
  }
  if (errors.length) throw new FileValidationBatchError(errors);

  const existing = await prisma.assessmentFile.count({ where: { assessmentId, enrollmentId } });
  if (existing + files.length > MAX_ASSESSMENT_FILES) {
    throw badRequest(`Up to ${MAX_ASSESSMENT_FILES} files can be attached here (${existing} already are).`);
  }

  const stored: StoredUpload[] = [];
  try {
    for (const { file, mimeType } of checked) {
      stored.push(await storeUpload("assessment-files", file, mimeType!));
    }
    await prisma.assessmentFile.createMany({
      data: stored.map((s) => ({ ...s, assessmentId, enrollmentId, uploadedById: viewer.id })),
    });
  } catch (error) {
    await deleteStoredUploads(stored.map((s) => s.storageKey));
    throw error;
  }
  return { added: stored.length };
}

export async function getAssessmentFile(viewer: Viewer, assessmentId: number, fileId: string) {
  await loadAssessment(viewer, assessmentId);
  const file = await prisma.assessmentFile.findFirst({ where: { id: fileId, assessmentId } });
  if (!file) throw notFoundError("File not found.");
  return file;
}

export async function deleteAssessmentFile(viewer: Viewer, assessmentId: number, fileId: string) {
  const file = await getAssessmentFile(viewer, assessmentId, fileId);
  await prisma.assessmentFile.delete({ where: { id: file.id } });
  await deleteStoredUploads([file.storageKey]);
  return file;
}

/** Classwork the students haven't been given yet stays hidden, and so do its files. */
const visibleToStudents = {
  OR: [{ assignmentId: null }, { assignment: { status: { in: [AssignmentStatus.PUBLISHED, AssignmentStatus.CLOSED] } } }],
} satisfies Prisma.AssessmentWhereInput;

/** A student's own checked paper; anything else doesn't exist as far as they're told. */
export async function getMyAssessmentFile(userId: string, fileId: string) {
  const file = await prisma.assessmentFile.findFirst({
    where: { id: fileId, enrollment: { student: { userId } }, assessment: visibleToStudents },
  });
  if (!file) throw notFoundError("File not found.");
  return file;
}
