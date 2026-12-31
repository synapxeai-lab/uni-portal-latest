import { useEffect, useMemo, type ChangeEvent } from "react";
import { CircleCheck, FileText, ImagePlus, Plus, Trash2, Undo2 } from "lucide-react";

import {
  CERTIFICATE_ACCEPT,
  CERTIFICATE_TYPES,
  type CertificateType,
  IDENTITY_DOCUMENT_TYPES,
  IDENTITY_FIELDS,
  type IdentityDocumentType,
  isCertificateType,
  MAX_CERTIFICATES,
  STUDENT_DOCUMENT_LABELS,
  STUDENT_IMAGE_ACCEPT,
  validateStudentDocument,
} from "@portal/shared/files/student-documents";

import { ClassicButton, FieldError, FieldHint, FormLabel, inputErrorClass } from "@/components/classic/classic";
import { formatFileSize } from "@/components/files/format";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

import type { StudentDocument } from "./people-dialogs";

/** The Photo & Documents section of the student form: what's picked, removed and wrong. */
export interface DocumentDraft {
  images: Partial<Record<IdentityDocumentType, File>>;
  certificates: { key: number; type: CertificateType | ""; file: File | null }[];
  removedIds: string[];
}
export const EMPTY_DOCUMENTS: DocumentDraft = { images: {}, certificates: [], removedIds: [] };
/** Keyed by document type, or `certificate-<key>`. */
export type DocumentErrors = Record<string, string>;

export const documentUrl = (studentId: number, documentId: string, download = false) =>
  `/api/students/${studentId}/documents/${documentId}${download ? "?download=1" : ""}`;

/** Catches a missing, oversized or wrong kind of file before uploading. */
export function validateDocuments(draft: DocumentDraft, isEdit: boolean): DocumentErrors {
  const errors: DocumentErrors = {};
  for (const type of IDENTITY_DOCUMENT_TYPES) {
    const file = draft.images[type];
    const problem = file ? validateStudentDocument(file, type)?.message : undefined;
    if (problem) errors[type] = problem;
    else if (!file && !isEdit && type !== "PHOTO") errors[type] = `${STUDENT_DOCUMENT_LABELS[type]} image is required`;
  }
  for (const { key, type, file } of draft.certificates) {
    if (!type) errors[`certificate-${key}`] = "Pick the certificate's type";
    else if (!file) errors[`certificate-${key}`] = "Choose the certificate's file";
    else {
      const problem = validateStudentDocument(file, type)?.message;
      if (problem) errors[`certificate-${key}`] = problem;
    }
  }
  return errors;
}

/** The student form as multipart when documents changed, else the plain text payload. */
export function withDocuments(payload: Record<string, string>, draft: DocumentDraft): FormData | Record<string, string> {
  const images = Object.entries(draft.images) as [IdentityDocumentType, File][];
  if (images.length === 0 && draft.certificates.length === 0 && draft.removedIds.length === 0) return payload;
  const body = new FormData();
  for (const [name, value] of Object.entries(payload)) body.append(name, value);
  for (const [type, file] of images) body.append(IDENTITY_FIELDS[type], file);
  for (const { file } of draft.certificates) body.append("certificates", file!);
  body.append("certificateTypes", JSON.stringify(draft.certificates.map((c) => c.type)));
  body.append("removeDocumentIds", JSON.stringify(draft.removedIds));
  return body;
}

const linkButton =
  "inline-flex cursor-pointer items-center gap-1 rounded-sm text-[0.78rem] font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/** Student photo or one side of the CNIC: a preview with choose / replace / remove. */
function ImageField({
  type,
  required,
  file,
  currentUrl,
  received,
  error,
  disabled,
  onPick,
  onRemove,
}: {
  type: IdentityDocumentType;
  required: boolean;
  file: File | undefined;
  currentUrl: string | null;
  /** Already sent, but not shown back (the parent's form). */
  received: boolean;
  error?: string;
  disabled: boolean;
  onPick: (file: File) => void;
  /** Undoes a picked file, or removes the saved photo. */
  onRemove?: () => void;
}) {
  const id = `student-doc-${type}`;
  const picked = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (picked && URL.revokeObjectURL(picked)), [picked]);
  const preview = picked ?? currentUrl;
  return (
    <div className="relative mb-[1.1rem] min-w-0">
      <FormLabel htmlFor={id} required={required}>
        {STUDENT_DOCUMENT_LABELS[type]}
      </FormLabel>
      <input
        id={id}
        type="file"
        accept={STUDENT_IMAGE_ACCEPT}
        disabled={disabled}
        className="peer sr-only"
        onChange={(e) => {
          const next = e.target.files?.[0];
          if (next) onPick(next);
          e.target.value = "";
        }}
      />
      <label
        htmlFor={id}
        className={cn(
          "flex h-[132px] cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/40 text-muted-foreground hover:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-default peer-disabled:opacity-60",
          error && inputErrorClass,
        )}
      >
        {preview ? (
          <img src={preview} alt={STUDENT_DOCUMENT_LABELS[type]} className="h-full w-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-1 text-[0.78rem]">
            {received ? <CircleCheck className="size-5 text-success" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />}
            {received ? "Received" : "Choose image"}
          </span>
        )}
      </label>
      <div className="mt-1 flex min-h-[1.2rem] items-center justify-between gap-2">
        <span className="truncate text-[0.72rem] text-muted-foreground">{file ? file.name : preview || received ? "Select the image to replace it" : ""}</span>
        {onRemove ? (
          <button type="button" className={cn(linkButton, "shrink-0")} onClick={onRemove} disabled={disabled}>
            {file && (currentUrl || received) ? "Undo" : "Remove"}
          </button>
        ) : null}
      </div>
      <FieldError>{error}</FieldError>
    </div>
  );
}

let nextKey = 1;

export function StudentDocumentFields({
  studentId,
  existing,
  draft,
  errors,
  disabled,
  onChange,
}: {
  studentId?: number;
  existing: Pick<StudentDocument, "id" | "type" | "fileName">[];
  draft: DocumentDraft;
  errors: DocumentErrors;
  disabled: boolean;
  onChange: (draft: DocumentDraft) => void;
}) {
  const setImage = (type: IdentityDocumentType, file: File | undefined) => {
    const { [type]: _old, ...rest } = draft.images;
    onChange({ ...draft, images: file ? { ...rest, [type]: file } : rest });
  };
  const toggleRemoved = (id: string) =>
    onChange({
      ...draft,
      removedIds: draft.removedIds.includes(id) ? draft.removedIds.filter((x) => x !== id) : [...draft.removedIds, id],
    });
  const setCertificate = (key: number, change: Partial<DocumentDraft["certificates"][number]>) =>
    onChange({ ...draft, certificates: draft.certificates.map((c) => (c.key === key ? { ...c, ...change } : c)) });

  const saved = existing.filter((d) => isCertificateType(d.type));
  const count = saved.filter((d) => !draft.removedIds.includes(d.id)).length + draft.certificates.length;

  return (
    <>
      {IDENTITY_DOCUMENT_TYPES.map((type) => {
        const current = existing.find((d) => d.type === type && !draft.removedIds.includes(d.id));
        const file = draft.images[type];
        return (
          <ImageField
            key={type}
            type={type}
            required={type !== "PHOTO"}
            file={file}
            currentUrl={current && studentId ? documentUrl(studentId, current.id) : null}
            received={Boolean(current && !studentId)}
            error={errors[type]}
            disabled={disabled}
            onPick={(next) => setImage(type, next)}
            onRemove={
              file ? () => setImage(type, undefined) : type === "PHOTO" && current ? () => toggleRemoved(current.id) : undefined
            }
          />
        );
      })}

      <div className="col-span-full mb-[1.1rem]">
        <FormLabel>Certificates</FormLabel>
        <div className="flex flex-col gap-2">
          {saved.map((d) => {
            const removed = draft.removedIds.includes(d.id);
            return (
              <div key={d.id} className="flex items-center gap-3 rounded-md border border-border px-3 py-2 text-[0.84rem]">
                <FileText className="size-4 shrink-0 text-primary" aria-hidden />
                <span className={cn("min-w-0 flex-1 truncate", removed && "text-muted-foreground line-through")}>
                  <strong className="font-semibold">{STUDENT_DOCUMENT_LABELS[d.type]}</strong> · {d.fileName}
                </span>
                <button type="button" className={cn(linkButton, "shrink-0")} disabled={disabled} onClick={() => toggleRemoved(d.id)}>
                  {removed ? <Undo2 className="size-3.5" aria-hidden /> : <Trash2 className="size-3.5" aria-hidden />}
                  {removed ? "Undo" : "Remove"}
                </button>
              </div>
            );
          })}
          {draft.certificates.map((c) => {
            const id = `student-certificate-${c.key}`;
            const error = errors[`certificate-${c.key}`];
            return (
              <div key={c.key}>
                <div className="relative flex items-center gap-3 max-[560px]:flex-wrap">
                  <Select
                    aria-label="Certificate type"
                    value={c.type}
                    disabled={disabled}
                    onChange={(e: ChangeEvent<HTMLSelectElement>) => setCertificate(c.key, { type: e.target.value as CertificateType | "" })}
                    className={cn("w-[210px] shrink-0 max-[560px]:w-full", error && !c.type && inputErrorClass)}
                  >
                    <option value="">Select type…</option>
                    {CERTIFICATE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {STUDENT_DOCUMENT_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                  <input
                    id={id}
                    type="file"
                    accept={CERTIFICATE_ACCEPT}
                    disabled={disabled}
                    className="peer sr-only"
                    onChange={(e) => {
                      const next = e.target.files?.[0];
                      if (next) setCertificate(c.key, { file: next });
                      e.target.value = "";
                    }}
                  />
                  <label
                    htmlFor={id}
                    className="min-w-0 flex-1 cursor-pointer truncate rounded-md border border-dashed border-border px-3 py-2 text-[0.84rem] text-muted-foreground hover:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
                  >
                    {c.file ? `${c.file.name} (${formatFileSize(c.file.size)})` : "Choose file"}
                  </label>
                  <button
                    type="button"
                    className={cn(linkButton, "shrink-0")}
                    aria-label="Remove certificate"
                    disabled={disabled}
                    onClick={() => onChange({ ...draft, certificates: draft.certificates.filter((x) => x.key !== c.key) })}
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
                <FieldError>{error}</FieldError>
              </div>
            );
          })}
          <div>
            <ClassicButton
              variant="outline"
              disabled={disabled || count >= MAX_CERTIFICATES}
              onClick={() => onChange({ ...draft, certificates: [...draft.certificates, { key: nextKey++, type: "", file: null }] })}
            >
              <Plus className="size-[14px]" /> Add certificate
            </ClassicButton>
          </div>
        </div>
        <FieldHint>
          Images can be JPEG, PNG or WebP; certificates can also be PDF. Up to 5MB each, {MAX_CERTIFICATES} certificates at most.
        </FieldHint>
      </div>
    </>
  );
}
