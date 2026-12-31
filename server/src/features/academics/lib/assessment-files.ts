import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

/** What the marks pages show of an attached file; the storage key stays on the server. */
export const assessmentFileSelect = {
  id: true,
  enrollmentId: true,
  fileName: true,
  mimeType: true,
  size: true,
  createdAt: true,
} satisfies Prisma.AssessmentFileSelect;

/** Runs a delete that takes marks items with it, then removes their attached files from storage. */
export async function deletingAssessmentFiles(where: Prisma.AssessmentWhereInput, remove: () => Promise<unknown>): Promise<void> {
  const files = await prisma.assessmentFile.findMany({ where: { assessment: where }, select: { storageKey: true } });
  await remove();
  await deleteStoredUploads(files.map((f) => f.storageKey));
}
