import { getExtension, SUPPORTED_FILE_TYPES } from "./validation";

/** Files a teacher attaches to a marks item, per target: the whole assessment, or one student's paper. */
export const MAX_ASSESSMENT_FILES = 10;

/**
 * The content type to store and serve for a file name, or null when its
 * extension isn't supported. Taken from the extension, never from the
 * browser's claim, so an upload can't be served as a web page.
 */
export function contentTypeForFileName(fileName: string): string | null {
  const extension = getExtension(fileName);
  const type = SUPPORTED_FILE_TYPES.find((t) => t.extensions.includes(extension));
  if (!type) return null;
  if (extension === "jpg") return "image/jpeg";
  // Images and videos list one type per extension; documents list the old and new Office types in extension order.
  const exact = type.mimeTypes.find((mime) => mime.endsWith(`/${extension}`));
  if (exact) return exact;
  if (extension === "mov") return "video/quicktime";
  return type.mimeTypes[Math.max(0, type.extensions.indexOf(extension))] ?? type.mimeTypes[0];
}
