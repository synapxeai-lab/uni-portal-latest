import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router";
import { CircleCheck, Link2Off, LoaderCircle } from "lucide-react";

import { ADMISSION_TOKEN_HEADER } from "@portal/shared/sales/leads";

import { Alert, ClassicButton } from "@/components/classic/classic";
import {
  type DocumentDraft,
  type DocumentErrors,
  EMPTY_DOCUMENTS,
  StudentDocumentFields,
  validateDocuments,
  withDocuments,
} from "@/features/academics/components/student-document-fields";
import { SectionTitle, studentFormGrid, useStudentForm } from "@/features/academics/components/student-form-fields";
import type { AdmissionFormView } from "@/features/sales/api";
import { api, getApiError } from "@/lib/api";

/**
 * The admission form a parent or student opens from their private link,
 * without signing in. The link's token sits after the # and travels in a
 * header, so it never appears in a server log.
 */

function Message({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
      {icon}
      <h2 className="font-heading text-lg font-extrabold">{title}</h2>
      <div className="max-w-[420px] text-sm leading-relaxed text-mid-foreground">{children}</div>
    </div>
  );
}

const DeadLink = () => (
  <Message icon={<Link2Off className="size-9 text-muted-foreground" aria-hidden />} title="This link doesn't work any more">
    It may have expired or been replaced by a newer one. Please ask the admissions office for a new link.
  </Message>
);

const Submitted = () => (
  <Message icon={<CircleCheck className="size-10 text-success" aria-hidden />} title="Form submitted">
    Thank you. The admissions office will check the form and contact you. You can close this page.
  </Message>
);

function AdmissionForm({
  view,
  token,
  onSubmitted,
  onClosed,
}: {
  view: Extract<AdmissionFormView, { submitted: false }>;
  token: string;
  onSubmitted: () => void;
  onClosed: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [documents, setDocuments] = useState<DocumentDraft>(EMPTY_DOCUMENTS);
  const [documentErrors, setDocumentErrors] = useState<DocumentErrors>({});
  const [sending, setSending] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [edited, setEdited] = useState(false);
  const busy = sending !== null;
  const details = useStudentForm({
    initial: Object.fromEntries(Object.entries(view.answers).map(([name, value]) => [name, value == null ? "" : String(value)])),
    categories: view.programmes,
    busy,
    idPrefix: "admission",
    onEdit: () => {
      setError("");
      setEdited(true);
    },
  });

  // Leaving by accident would lose what was typed.
  useEffect(() => {
    if (!edited) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [edited]);

  const showProblem = (message: string) => {
    setError(message);
    // A field's error is scrolled to for every form (lib/form-errors.ts); this shows the others, at the top.
    requestAnimationFrame(() => {
      if (!formRef.current?.querySelector("[data-error]")) formRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    });
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const values = details.validated();
    // A form sent back already has its CNIC images.
    const problems = validateDocuments(documents, view.documents.length > 0);
    setDocumentErrors(problems);
    if (!values || Object.keys(problems).length) return showProblem("Some details are missing or wrong. They're marked in red.");
    setSending(0);
    setError("");
    try {
      await api.post("/admission", withDocuments(values, documents), {
        headers: { [ADMISSION_TOKEN_HEADER]: token },
        onUploadProgress: ({ progress }) => setSending(Math.round((progress ?? 0) * 100)),
      });
      setEdited(false);
      onSubmitted();
    } catch (failure) {
      setSending(null);
      const body = getApiError(failure);
      if (body?.code === "LINK_INVALID") return onClosed();
      details.showErrors(body?.fieldErrors);
      showProblem(body?.message ?? "The form couldn't be sent. Check your internet connection and try again.");
    }
  }

  return (
    <form ref={formRef} onSubmit={submit} noValidate>
      {view.correctionNote ? (
        <div role="status" className="mb-5 rounded-md border border-warning-border bg-warning-soft px-4 py-3 text-sm text-warning">
          <strong className="block">Please correct this and submit again:</strong>
          <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{view.correctionNote}</span>
        </div>
      ) : (
        <p className="mb-5 text-sm leading-relaxed text-mid-foreground">
          Fill in the student's details and add clear photos of both sides of the CNIC. Fields marked{" "}
          <span className="text-destructive">*</span> are required.
        </p>
      )}
      <div className={studentFormGrid}>
        {details.fields}
        <SectionTitle>Photo &amp; Documents</SectionTitle>
        <StudentDocumentFields
          existing={view.documents}
          draft={documents}
          errors={documentErrors}
          disabled={busy}
          onChange={(next) => {
            setDocuments(next);
            setDocumentErrors({});
            setError("");
            setEdited(true);
          }}
        />
      </div>
      {error ? <Alert>{error}</Alert> : null}
      <ClassicButton type="submit" disabled={busy} className="w-full py-3 md:ml-auto md:flex md:w-auto md:px-10">
        {sending === null ? "Submit Form" : sending < 100 ? `Sending… ${sending}%` : "Finishing…"}
      </ClassicButton>
      <p className="mt-4 text-[0.78rem] text-muted-foreground">Only the institute's administrators can open the documents you upload.</p>
    </form>
  );
}

function AdmissionContent({ token }: { token: string }) {
  const [outcome, setOutcome] = useState<"submitted" | "closed" | null>(null);
  const query = useQuery({
    queryKey: ["admission", token],
    queryFn: async () => (await api.get<AdmissionFormView>("/admission", { headers: { [ADMISSION_TOKEN_HEADER]: token } })).data,
    enabled: token !== "",
    // A refresh in the background would replace what's being typed.
    staleTime: Infinity,
    gcTime: 0,
  });
  if (!token || outcome === "closed" || getApiError(query.error)?.code === "LINK_INVALID") return <DeadLink />;
  if (outcome === "submitted" || query.data?.submitted) return <Submitted />;
  if (query.data) return <AdmissionForm view={query.data} token={token} onSubmitted={() => setOutcome("submitted")} onClosed={() => setOutcome("closed")} />;
  if (query.isError) {
    return (
      <Message icon={<Link2Off className="size-9 text-muted-foreground" aria-hidden />} title="The form couldn't be opened">
        <p className="mb-4">{getApiError(query.error)?.message ?? "Check your internet connection and try again."}</p>
        <ClassicButton onClick={() => void query.refetch()}>Try again</ClassicButton>
      </Message>
    );
  }
  return (
    <div role="status" className="flex justify-center py-20 text-muted-foreground">
      <LoaderCircle className="size-7 animate-spin" aria-hidden />
      <span className="sr-only">Opening the form…</span>
    </div>
  );
}

export default function AdmissionFormPage() {
  const token = useLocation().hash.slice(1);
  useEffect(() => {
    document.title = "Admission Form · EITHM";
  }, []);
  return (
    <div className="min-h-screen bg-background">
      <main className="mx-auto w-full max-w-[980px] px-3 py-6 min-[481px]:px-4 md:py-10">
        <header className="mb-5 flex flex-col items-center gap-2 text-center">
          <img
            src="/brand/eithm-pk.png"
            alt="Elevate Institute of Tourism & Hospitality Management"
            width={1620}
            height={580}
            className="h-[56px] w-auto md:h-[72px] dark:rounded-lg dark:bg-white dark:p-1.5"
          />
          <h1 className="font-heading text-[1.35rem] font-extrabold">Admission Form</h1>
        </header>
        <div className="rounded-2xl border border-t-4 border-border border-t-gold bg-card p-7 shadow-lg max-md:p-4">
          <AdmissionContent key={token} token={token} />
        </div>
      </main>
    </div>
  );
}
