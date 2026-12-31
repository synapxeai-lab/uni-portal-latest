import { type FileValidationError, MAX_IMAGE_SIZE_BYTES } from "./validation";

/**
 * A student's photo, CNIC images and certificates, uploaded by an admin with
 * the student's record. Keys match the StudentDocumentType database enum.
 */
export const CERTIFICATE_TYPES = [
  "MATRIC",
  "INTERMEDIATE",
  "DEGREE",
  "DOMICILE",
  "CHARACTER_CERTIFICATE",
  "OTHER",
] as const;
export type CertificateType = (typeof CERTIFICATE_TYPES)[number];

export const IDENTITY_DOCUMENT_TYPES = ["PHOTO", "CNIC_FRONT", "CNIC_BACK"] as const;
export type IdentityDocumentType = (typeof IDENTITY_DOCUMENT_TYPES)[number];

export type StudentDocumentType = IdentityDocumentType | CertificateType;

export const STUDENT_DOCUMENT_LABELS: Record<StudentDocumentType, string> = {
  PHOTO: "Student Photo",
  CNIC_FRONT: "CNIC Front",
  CNIC_BACK: "CNIC Back",
  MATRIC: "Matric",
  INTERMEDIATE: "Intermediate",
  DEGREE: "Degree",
  DOMICILE: "Domicile",
  CHARACTER_CERTIFICATE: "Character Certificate",
  OTHER: "Other",
};

export const isCertificateType = (type: string): type is CertificateType =>
  (CERTIFICATE_TYPES as readonly string[]).includes(type);

/** Multipart field each identity image is sent in. */
export const IDENTITY_FIELDS = {
  PHOTO: "photo",
  CNIC_FRONT: "cnicFront",
  CNIC_BACK: "cnicBack",
} as const satisfies Record<IdentityDocumentType, string>;

export const MAX_STUDENT_DOCUMENT_BYTES = MAX_IMAGE_SIZE_BYTES;
export const MAX_CERTIFICATES = 10;

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const CERTIFICATE_FILE_TYPES = [...IMAGE_TYPES, "application/pdf"];
export const STUDENT_IMAGE_ACCEPT = IMAGE_TYPES.join(",");
export const CERTIFICATE_ACCEPT = CERTIFICATE_FILE_TYPES.join(",");

/** Size and type rules for one document; `file.type` is the browser's claim or the type the server detected. */
export function validateStudentDocument(
  file: { name: string; size: number; type: string },
  type: StudentDocumentType,
): FileValidationError | null {
  const error = (message: string) => ({ fileName: file.name, message: `"${file.name}" ${message}` });
  if (file.size === 0) return error("is empty and can't be uploaded.");
  if (file.size > MAX_STUDENT_DOCUMENT_BYTES) {
    return error(`is larger than the ${Math.round(MAX_STUDENT_DOCUMENT_BYTES / (1024 * 1024))}MB limit.`);
  }
  if (isCertificateType(type)) {
    return CERTIFICATE_FILE_TYPES.includes(file.type) ? null : error("must be a PDF or an image (JPEG, PNG or WebP).");
  }
  return IMAGE_TYPES.includes(file.type) ? null : error("must be an image (JPEG, PNG or WebP).");
}
