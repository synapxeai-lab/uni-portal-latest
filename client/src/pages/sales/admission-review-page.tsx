import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import { FileText } from "lucide-react";
import { toast } from "sonner";

import { STUDENT_DOCUMENT_LABELS } from "@portal/shared/files/student-documents";

import { QueryView } from "@/app/route-states";
import { Alert, ClassicButton, ClassicModal, FieldError, FormLabel, ModalActions } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { PageSkeleton } from "@/components/states/skeletons";
import { Card } from "@/components/ui/card";
import { DateTimeText } from "@/components/ui/date-time-text";
import Link from "@/components/ui/link";
import { Textarea } from "@/components/ui/textarea";
import { useDepartments, useProgrammeCategories } from "@/features/academics/api";
import { DocumentViewer } from "@/features/academics/components/document-viewer";
import { type CreatedLogin, LoginCreatedDialog } from "@/features/academics/components/people-dialogs";
import { studentFormGrid, useStudentForm } from "@/features/academics/components/student-form-fields";
import { runAction } from "@/features/academics/components/ui";
import { type AdmissionReview, salesAction, useSalesQuery } from "@/features/sales/api";
import { useRouter } from "@/lib/navigation";

function SendBackModal({ leadId, onClose }: { leadId: number; onClose: () => void }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <ClassicModal open onClose={onClose} title="Send Back for Corrections" width={480}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (note.trim().length < 3) return setError("Say what needs correcting");
          setSaving(true);
          const sent = await runAction(salesAction("post", `/admissions/${leadId}/return`, { note }), "Form sent back.");
          setSaving(false);
          if (sent) onClose();
        }}
      >
        <p className="mb-4 text-sm text-mid-foreground">
          The family's link works again for 7 days, with their answers filled in and your note at the top. The lead's owner is told too, so they can let the family know.
        </p>
        <FormLabel htmlFor="return-note" required>
          What needs correcting?
        </FormLabel>
        <Textarea
          id="return-note"
          value={note}
          maxLength={1000}
          onChange={(e) => {
            setNote(e.target.value);
            setError("");
          }}
          placeholder="e.g. The back of the CNIC is blurred. Please send a clearer photo."
        />
        <FieldError>{error}</FieldError>
        <ModalActions>
          <ClassicButton variant="outline" onClick={onClose}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" disabled={saving}>
            Send Back
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}

function ReviewForm({ review, onAdmitted }: { review: AdmissionReview; onAdmitted: (login: CreatedLogin | null, studentId: number) => void }) {
  const { lead, documents, matches } = review;
  const categories = useProgrammeCategories().data?.categories ?? [];
  const departments = useDepartments().data?.departments ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const [returning, setReturning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const details = useStudentForm({
    initial: Object.fromEntries(Object.entries(review.answers ?? {}).map(([name, value]) => [name, String(value)])),
    categories,
    office: { departments },
    busy: saving,
    onEdit: () => setError(""),
  });
  const urlFor = (documentId: string) => `/api/sales/admissions/${lead.id}/documents/${documentId}`;

  async function admit(e: FormEvent) {
    e.preventDefault();
    const values = details.validated();
    if (!values) return setError("Some details are missing or wrong. They're marked below.");
    setSaving(true);
    setError("");
    const result = await salesAction<{ studentId: number; login: CreatedLogin | null }>("post", `/admissions/${lead.id}/approve`, values, { admits: true });
    setSaving(false);
    if (result.status !== "success" || !result.data) {
      if (result.status === "error") {
        details.showErrors(result.fieldErrors);
        setError(result.message);
      }
      return;
    }
    toast.success(`${values.name} admitted.`);
    onAdmitted(result.data.login, result.data.studentId);
  }

  return (
    <form onSubmit={admit} noValidate className="grid grid-cols-[minmax(0,1fr)_320px] items-start gap-4 max-[1100px]:grid-cols-1">
      <Card className="gap-0 p-5 max-[560px]:p-4">
        {matches.length ? (
          <Alert>
            <span>
              A student with this CNIC or email already exists:{" "}
              {matches.map((m, i) => (
                <span key={m.id}>
                  {i ? ", " : ""}
                  <Link href={`/admin/students/${m.id}`} className="font-semibold underline">
                    {m.name} ({m.rollNo})
                  </Link>
                </span>
              ))}
            </span>
          </Alert>
        ) : null}
        {error ? <Alert>{error}</Alert> : null}
        <p className="mb-4 text-sm text-mid-foreground">Compare the answers with the documents, correct small mistakes here, and set the roll no, program, batch and section.</p>
        <div className={studentFormGrid}>{details.fields}</div>
        <ModalActions>
          <ClassicButton variant="outline" disabled={saving} onClick={() => setReturning(true)}>
            Send Back
          </ClassicButton>
          <ClassicButton type="submit" disabled={saving}>
            {saving ? "Admitting…" : "Admit Student"}
          </ClassicButton>
        </ModalActions>
      </Card>
      <Card className="gap-0 p-4 max-[1100px]:order-first min-[1101px]:sticky min-[1101px]:top-[96px]">
        <h2 className="mb-3 font-heading text-base font-bold">Documents</h2>
        <ul className="grid grid-cols-1 gap-3 max-[1100px]:grid-cols-3 max-[640px]:grid-cols-2">
          {documents.map((d) => (
            <li key={d.id}>
              <button type="button" onClick={() => setOpenId(d.id)} className="block w-full overflow-hidden rounded-md border border-border text-left transition-colors hover:border-gold">
                {d.mimeType.startsWith("image/") ? (
                  <img src={urlFor(d.id)} alt="" className="h-[130px] w-full bg-muted object-contain" />
                ) : (
                  <span className="flex h-[70px] items-center justify-center bg-muted text-muted-foreground">
                    <FileText className="size-6" aria-hidden />
                  </span>
                )}
                <span className="block truncate px-3 py-2 text-[0.82rem] font-semibold">{STUDENT_DOCUMENT_LABELS[d.type]}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <DocumentViewer urlFor={urlFor} documents={documents} openId={openId} onOpen={setOpenId} onClose={() => setOpenId(null)} />
      {returning ? <SendBackModal leadId={lead.id} onClose={() => setReturning(false)} /> : null}
    </form>
  );
}

/** One family's form: answers and documents side by side, to admit the student or send it back. */
export default function AdmissionReviewPage() {
  const { id } = useParams();
  const router = useRouter();
  const query = useSalesQuery<AdmissionReview>(`/admissions/${id}`);
  // Held here: the form itself disappears once the student is admitted.
  const [admitted, setAdmitted] = useState<{ login: CreatedLogin | null; studentId: number } | null>(null);
  return (
    <QueryView
      query={query}
      loading={
        <PageContainer>
          <PageSkeleton />
        </PageContainer>
      }
    >
      {(review) => {
        const studentId = review.lead.studentId;
        return (
          <PageContainer className="gap-4">
            <SectionHeader
              title={review.lead.studentName}
              description={`Lead owner: ${review.lead.owner?.name ?? "none"} · ${review.lead.phone}`}
              breadcrumbs={[{ label: "Admission Forms", href: "/sales/admissions" }, { label: review.lead.studentName }]}
              breadcrumbsHomeHref="/sales"
              actions={
                <Link href={`/sales/leads/${review.lead.id}`} className="text-sm font-semibold text-primary hover:underline">
                  Open lead
                </Link>
              }
            />
            {review.status === "SUBMITTED" ? (
              <>
                {review.submittedAt ? (
                  <p className="text-sm text-muted-foreground">
                    Submitted <DateTimeText value={review.submittedAt} />
                  </p>
                ) : null}
                <ReviewForm
                  key={review.submittedAt?.getTime()}
                  review={review}
                  onAdmitted={(login, newId) => (login ? setAdmitted({ login, studentId: newId }) : router.push(`/admin/students/${newId}`))}
                />
              </>
            ) : (
              <Card className="gap-3 p-6 text-sm">
                {review.status === "APPROVED" ? (
                  <p>
                    This student has been admitted.{" "}
                    {studentId ? (
                      <Link href={`/admin/students/${studentId}`} className="font-semibold text-primary underline">
                        Open student record
                      </Link>
                    ) : (
                      "The student record has since been deleted."
                    )}
                  </p>
                ) : review.status === "RETURNED" ? (
                  <>
                    <p>Sent back to the family. It returns to this list when they submit it again.</p>
                    {review.correctionNote ? <p className="rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-warning">{review.correctionNote}</p> : null}
                  </>
                ) : review.status === "CANCELLED" ? (
                  <p>This form was cancelled because the lead moved to another stage.</p>
                ) : (
                  <p>The family hasn't submitted this form yet.</p>
                )}
              </Card>
            )}
            <LoginCreatedDialog
              login={admitted?.login ?? null}
              onClose={() => {
                if (admitted) router.push(`/admin/students/${admitted.studentId}`);
                setAdmitted(null);
              }}
            />
          </PageContainer>
        );
      }}
    </QueryView>
  );
}
