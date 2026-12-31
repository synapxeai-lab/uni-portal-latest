import { useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { Download, Eye, FileText, Plus, RefreshCw, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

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
  type StudentDocumentType,
  validateStudentDocument,
} from "@portal/shared/files/student-documents";

import { QueryView } from "@/app/route-states";
import {
  BackLink,
  BlockHeading,
  ClassicButton,
  ClassicConfirm,
  StatusPill,
  useViewMode,
  ViewToggle,
} from "@/components/classic/classic";
import { formatFileSize } from "@/components/files/format";
import { PageContainer } from "@/components/page/page-container";
import { ListSkeleton } from "@/components/states/skeletons";
import { DateTimeText } from "@/components/ui/date-time-text";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { universityAction, useUniversityQuery } from "@/features/academics/api";
import { DocumentViewer } from "@/features/academics/components/document-viewer";
import type { StudentDocument, StudentRecord } from "@/features/academics/components/people-dialogs";
import { documentUrl } from "@/features/academics/components/student-document-fields";
import { cn } from "@/lib/utils";

/**
 * One student's photo, CNIC images and certificates (admin): as a gallery of
 * previews or a checklist that shows what's missing. Files are added,
 * replaced and removed here; both views open the same full-size viewer.
 */

/** A place for a document: an existing one, or a type with nothing uploaded yet. */
interface Slot {
  key: string;
  type: StudentDocumentType;
  document: StudentDocument | null;
}

const isRequired = (type: StudentDocumentType) => type === "CNIC_FRONT" || type === "CNIC_BACK";
const isIdentity = (type: StudentDocumentType): type is IdentityDocumentType => type in IDENTITY_FIELDS;

const slot = (type: StudentDocumentType, document: StudentDocument | null): Slot => ({ key: document?.id ?? type, type, document });

/** What the row and card menus can do, shared by both views. */
interface Actions {
  busy: string | null;
  open: (id: string) => void;
  pick: (slot: Slot) => void;
  remove: (document: StudentDocument) => void;
}

export default function StudentDocumentsPage() {
  const id = Number(useParams().id);
  const query = useUniversityQuery<{ student: StudentRecord }>(`/students/${id}`);
  return (
    <PageContainer className="gap-0">
      <BackLink fallback={`/admin/students/${id}`}>Back to Student</BackLink>
      <div className="mt-4">
        <QueryView query={query} loading={<ListSkeleton rows={6} />}>
          {({ student }) => <Documents key={student.id} student={student} />}
        </QueryView>
      </div>
    </PageContainer>
  );
}

function Documents({ student }: { student: StudentRecord }) {
  const [view, setView] = useViewMode("student-documents", "list");
  const [openId, setOpenId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<StudentDocument | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<Slot | null>(null);

  const documents = student.documents ?? [];
  const identity = IDENTITY_DOCUMENT_TYPES.map((type) => slot(type, documents.find((d) => d.type === type) ?? null));
  const certificates = CERTIFICATE_TYPES.flatMap((type) => documents.filter((d) => d.type === type).map((d) => slot(type, d)));
  const missing = CERTIFICATE_TYPES.filter((type) => type !== "OTHER" && !certificates.some((c) => c.type === type)).map((type) => slot(type, null));
  // The viewer steps through them in the order the page shows them.
  const ordered = [...identity, ...certificates].flatMap((s) => (s.document ? [s.document] : []));
  const missingCnic = identity.filter((s) => isRequired(s.type) && !s.document);
  const full = certificates.length >= MAX_CERTIFICATES;

  async function send(key: string, body: FormData, message: string) {
    setBusy(key);
    const result = await universityAction("put", `/students/${student.id}`, body);
    setBusy(null);
    if (result.status === "success") toast.success(message);
    else toast.error(result.message);
  }

  /** Opens the file picker for a slot; the chosen file uploads right away. */
  function pick(next: Slot) {
    target.current = next;
    input.current!.accept = isIdentity(next.type) ? STUDENT_IMAGE_ACCEPT : CERTIFICATE_ACCEPT;
    input.current!.click();
  }

  function upload(file: File) {
    const { key, type, document } = target.current!;
    const problem = validateStudentDocument(file, type);
    if (problem) return void toast.error(problem.message);
    const body = new FormData();
    if (isIdentity(type)) {
      body.append(IDENTITY_FIELDS[type], file);
    } else {
      body.append("certificates", file);
      body.append("certificateTypes", JSON.stringify([type]));
      if (document) body.append("removeDocumentIds", JSON.stringify([document.id]));
    }
    void send(key, body, `${STUDENT_DOCUMENT_LABELS[type]} ${document ? "replaced" : "uploaded"}.`);
  }

  const actions: Actions = { busy, open: setOpenId, pick, remove: setRemoving };
  const View = view === "cards" ? Gallery : Checklist;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="mb-[0.35rem] font-heading text-[1.4rem] font-extrabold text-foreground">{student.name}&apos;s Documents</h1>
          <p className="text-[0.85rem] text-muted-foreground">
            {student.rollNo} · Batch {student.batch} · Section {student.section}
          </p>
        </div>
        <ViewToggle view={view} onChange={setView} labels={{ cards: "Gallery", list: "Checklist" }} />
      </div>

      <div
        role="status"
        className={cn(
          "mb-6 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] border px-4 py-3 text-[0.88rem]",
          missingCnic.length ? "border-warning-border bg-warning-soft text-warning" : "border-border bg-card text-mid-foreground",
        )}
      >
        <strong className="font-bold">
          {missingCnic.length
            ? `Missing: ${missingCnic.map((s) => STUDENT_DOCUMENT_LABELS[s.type]).join(" and ")}`
            : "CNIC complete"}
        </strong>
        <span>
          {documents.length} document{documents.length === 1 ? "" : "s"} uploaded
        </span>
      </div>

      <View title="Photo and CNIC" slots={identity} actions={actions} studentId={student.id} />
      <View
        title="Certificates"
        slots={[...certificates, ...missing]}
        actions={actions}
        studentId={student.id}
        action={
          <AddCertificate disabled={full || busy !== null} onPick={(type) => pick({ key: "new", type, document: null })} busy={busy === "new"} />
        }
      />
      <p className="text-[0.78rem] text-muted-foreground">
        Images can be JPEG, PNG or WebP; certificates can also be PDF. Up to 5MB each, {MAX_CERTIFICATES} certificates at most.
      </p>

      <input
        ref={input}
        type="file"
        hidden
        aria-label="Document file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) upload(file);
        }}
      />
      <DocumentViewer urlFor={(documentId) => documentUrl(student.id, documentId)} documents={ordered} openId={openId} onOpen={setOpenId} onClose={() => setOpenId(null)} />
      <ClassicConfirm
        open={removing !== null}
        title="Remove Document"
        message={removing ? `Remove ${STUDENT_DOCUMENT_LABELS[removing.type]} (${removing.fileName})? The file is deleted for good.` : ""}
        confirmLabel="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const document = removing!;
          setRemoving(null);
          const body = new FormData();
          body.append("removeDocumentIds", JSON.stringify([document.id]));
          void send(document.id, body, `${STUDENT_DOCUMENT_LABELS[document.type]} removed.`);
        }}
      />
    </>
  );
}

function AddCertificate({ disabled, busy, onPick }: { disabled: boolean; busy: boolean; onPick: (type: CertificateType) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ClassicButton variant="outline" size="sm" disabled={disabled}>
          <Plus className="size-[14px]" /> {busy ? "Uploading…" : "Add certificate"}
        </ClassicButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {CERTIFICATE_TYPES.map((type) => (
          <DropdownMenuItem key={type} onSelect={() => onPick(type)}>
            {STUDENT_DOCUMENT_LABELS[type]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface ViewProps {
  title: string;
  slots: Slot[];
  actions: Actions;
  studentId: number;
  action?: ReactNode;
}

const SectionHeading = ({ title, action }: Pick<ViewProps, "title" | "action">) => (
  <div className="mb-3 flex min-h-9 items-center justify-between gap-3">
    <BlockHeading className="mb-0">{title}</BlockHeading>
    {action}
  </div>
);

const iconButton =
  "inline-flex size-9 shrink-0 items-center justify-center rounded-md border border-border text-mid-foreground transition-colors hover:border-gold hover:bg-gold-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";

/** View, download, replace and (never for a CNIC image) remove; or upload when there's nothing yet. */
function SlotActions({ slot: { key, type, document }, slot: current, actions, studentId }: { slot: Slot; actions: Actions; studentId: number }) {
  const label = STUDENT_DOCUMENT_LABELS[type];
  const disabled = actions.busy !== null;
  if (!document) {
    return (
      <ClassicButton variant="outline" size="sm" disabled={disabled} aria-label={`Upload ${label}`} onClick={() => actions.pick(current)}>
        <Upload className="size-[14px]" /> {actions.busy === key ? "Uploading…" : "Upload"}
      </ClassicButton>
    );
  }
  return (
    <div className="flex gap-2">
      <button type="button" className={iconButton} aria-label={`View ${label}`} title="View" onClick={() => actions.open(document.id)}>
        <Eye className="size-4" aria-hidden />
      </button>
      <a className={iconButton} href={documentUrl(studentId, document.id, true)} aria-label={`Download ${label}`} title="Download">
        <Download className="size-4" aria-hidden />
      </a>
      <button type="button" className={iconButton} disabled={disabled} aria-label={`Replace ${label}`} title="Replace" onClick={() => actions.pick(current)}>
        <RefreshCw className={cn("size-4", actions.busy === key && "animate-spin")} aria-hidden />
      </button>
      {isRequired(type) ? null : (
        <button
          type="button"
          className={cn(iconButton, "hover:border-destructive-border hover:bg-destructive-soft hover:text-destructive")}
          disabled={disabled}
          aria-label={`Remove ${label}`}
          title="Remove"
          onClick={() => actions.remove(document)}
        >
          <Trash2 className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** The image itself, or a file icon for a PDF or an empty slot. */
function Thumbnail({ slot: { type, document }, studentId, small }: { slot: Slot; studentId: number; small?: boolean }) {
  if (document?.mimeType.startsWith("image/")) {
    return <img src={documentUrl(studentId, document.id)} alt={STUDENT_DOCUMENT_LABELS[type]} loading="lazy" className="h-full w-full object-contain" />;
  }
  return (
    <span className="flex flex-col items-center gap-1 text-[0.72rem] font-semibold text-muted-foreground">
      <FileText className={cn(small ? "size-5" : "size-8", document && "text-primary")} aria-hidden />
      {document && !small ? "PDF" : null}
    </span>
  );
}

const fileMeta = (document: StudentDocument) => (
  <>
    {formatFileSize(document.size)} · <DateTimeText value={document.createdAt} variant="date" />
  </>
);

/** A preview card per document. */
function Gallery({ title, slots, actions, studentId, action }: ViewProps) {
  return (
    <section className="mb-8">
      <SectionHeading title={title} action={action} />
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,250px),1fr))] gap-4">
        {slots.map((s) => {
          const { key, type, document } = s;
          return (
            <article
              key={key}
              className={cn("flex flex-col overflow-hidden rounded-[10px] border border-border bg-card", !document && "border-dashed bg-transparent")}
            >
              {document ? (
                <button
                  type="button"
                  aria-label={`Open ${STUDENT_DOCUMENT_LABELS[type]}`}
                  className="flex h-[180px] items-center justify-center bg-muted p-3 transition-colors hover:bg-gold-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={() => actions.open(document.id)}
                >
                  <Thumbnail slot={s} studentId={studentId} />
                </button>
              ) : (
                <div className="flex h-[180px] items-center justify-center">
                  <Thumbnail slot={s} studentId={studentId} />
                </div>
              )}
              <div className="flex flex-1 flex-col gap-3 border-t border-border p-4">
                <div className="min-w-0 flex-1">
                  <h2 className="font-heading text-[0.95rem] font-bold text-foreground">{STUDENT_DOCUMENT_LABELS[type]}</h2>
                  <p className="truncate text-[0.78rem] text-muted-foreground" title={document?.fileName}>
                    {document ? fileMeta(document) : isRequired(type) ? "Required, not uploaded" : "Not uploaded"}
                  </p>
                </div>
                <SlotActions slot={s} actions={actions} studentId={studentId} />
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** A row per document type with its status, so gaps stand out. */
function Checklist({ title, slots, actions, studentId, action }: ViewProps) {
  return (
    <section className="mb-8">
      <SectionHeading title={title} action={action} />
      <ul className="divide-y divide-border rounded-[10px] border border-border bg-card">
        {slots.map((s) => {
          const { key, type, document } = s;
          return (
            <li key={key} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
              <div className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted p-1">
                <Thumbnail small slot={s} studentId={studentId} />
              </div>
              <div className="min-w-0 flex-1 basis-[150px]">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-heading text-[0.95rem] font-bold text-foreground">{STUDENT_DOCUMENT_LABELS[type]}</h2>
                  <StatusPill tone={document ? "success" : isRequired(type) ? "error" : "muted"}>
                    {document ? "Uploaded" : isRequired(type) ? "Missing" : "Not uploaded"}
                  </StatusPill>
                </div>
                <p className="truncate text-[0.78rem] text-muted-foreground" title={document?.fileName}>
                  {document ? (
                    <>
                      {fileMeta(document)} · {document.fileName}
                    </>
                  ) : isRequired(type) ? (
                    "Required"
                  ) : (
                    "Optional"
                  )}
                </p>
              </div>
              <div className="max-[560px]:basis-full">
                <SlotActions slot={s} actions={actions} studentId={studentId} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
