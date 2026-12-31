import { type ChangeEvent, type FormEvent, type ReactNode, useEffect, useState } from "react";
import { Banknote, Camera, FileText, SearchCheck, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { PAYMENT_METHOD_LABELS, type PaymentMethod, type PaymentStatus } from "@portal/shared/academics/payments";
import { periodLabel } from "@portal/shared/academics/terms";
import { CERTIFICATE_ACCEPT, STUDENT_IMAGE_ACCEPT, validateStudentDocument } from "@portal/shared/files/student-documents";
import { dateToDay, formatDay, instituteToday } from "@portal/shared/sales/dates";

import { ClassicButton, ClassicModal, FieldError, FieldHint, FormGroup, FormLabel, inputErrorClass, ModalActions, RowButton } from "@/components/classic/classic";
import { formatFileSize } from "@/components/files/format";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { Textarea } from "@/components/ui/textarea";
import { shrinkImage } from "@/lib/shrink-image";
import { cn } from "@/lib/utils";

import { universityAction } from "../api";
import { FilePreview } from "./document-viewer";
import { FormDialog } from "./form-dialog";
import { Fact, formatRs } from "./ui";

export interface Payment {
  id: string;
  amount: number;
  method: PaymentMethod;
  reference: string | null;
  /** Cash only. */
  paidOn: Date | null;
  status: PaymentStatus;
  fileName: string | null;
  mimeType: string | null;
  size: number | null;
  rejectReason: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}
export interface AdminPayment extends Payment {
  decidedByName: string | null;
  /** Other payments with the same transaction number (only looked up while awaiting approval). */
  usedBefore: {
    id: string;
    status: PaymentStatus;
    amount: number;
    paidOn: Date | null;
    createdAt: Date;
    registration: { semester: string; year: number };
    student: { id: number; name: string; rollNo: string };
  }[];
}
interface Challan<P extends Payment> {
  id: number;
  amount: number;
  due: number;
  status: string;
  payments: P[];
}

const moment = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
/** The day cash was received, or a bank payment was sent in. */
const paymentDay = (p: { paidOn: Date | null; createdAt: Date }) => (p.paidOn ? formatDay(dateToDay(p.paidOn)) : `sent ${moment(p.createdAt)}`);
const STATUS: Record<PaymentStatus, { label: string; className: string }> = {
  PENDING: { label: "Awaiting approval", className: "text-warning" },
  APPROVED: { label: "Approved", className: "text-success" },
  REJECTED: { label: "Rejected", className: "text-destructive" },
};

/** "Approved by Admin, 31 Dec 2026" */
function decision(payment: Payment & { decidedByName?: string | null }) {
  const verb = payment.method === "CASH" ? "Recorded" : STATUS[payment.status].label;
  return `${verb}${payment.decidedByName ? ` by ${payment.decidedByName}` : ""}${payment.decidedAt ? `, ${moment(payment.decidedAt)}` : ""}`;
}

/** Who decided on the newest payment and when, under a challan's status. */
export function LastDecision({ payments }: { payments: AdminPayment[] }) {
  const latest = payments[0];
  return latest && latest.status !== "PENDING" ? <span className="mt-1 block text-xs text-muted-foreground">{decision(latest)}</span> : null;
}

/** Every payment made towards a challan, newest first. `own`: the student's own page. */
export function PaymentHistory({ payments, own = false }: { payments: (Payment & { decidedByName?: string | null })[]; own?: boolean }) {
  if (payments.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-2 border-l-2 border-border pl-3 text-[0.8rem] text-muted-foreground" aria-label="Payments">
      {payments.map((p) => (
        <li key={p.id} className="break-words">
          <span className="font-semibold text-foreground">{formatRs(p.amount)}</span> · {PAYMENT_METHOD_LABELS[p.method]}, {paymentDay(p)}
          {p.reference ? ` · ${p.reference}` : ""}
          <span className="block">
            <span className={cn("font-semibold", STATUS[p.status].className)}>{p.status === "PENDING" ? STATUS.PENDING.label : decision(p)}</span>
            {p.fileName ? (
              <>
                {" · "}
                <a
                  href={`/api${own ? "/my" : ""}/payments/${p.id}/receipt`}
                  target="_blank"
                  rel="noreferrer"
                  className="whitespace-nowrap font-semibold text-primary hover:underline"
                >
                  View receipt
                </a>
              </>
            ) : null}
          </span>
          {p.rejectReason ? <span className="block">Reason: {p.rejectReason}</span> : null}
        </li>
      ))}
    </ul>
  );
}

// ---- Student ---------------------------------------------------------------------------

type PayErrors = Partial<Record<"receipt" | "reference", string>>;

/** The student reports a bank payment: its receipt and, if they like, the transaction number. */
export function ReportPaymentDialog({ challan, period, onClose }: { challan: Challan<Payment>; period: string; onClose: () => void }) {
  const [receipt, setReceipt] = useState<File | null>(null);
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<PayErrors>({});
  const [pending, setPending] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const busy = pending || preparing;
  useEffect(() => {
    if (!receipt?.type.startsWith("image/")) return setPreview(null);
    const url = URL.createObjectURL(receipt);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [receipt]);
  const clear = (field: keyof PayErrors) => setErrors((current) => ({ ...current, [field]: undefined }));

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setPreparing(true);
    setReceipt(await shrinkImage(file));
    setPreparing(false);
    clear("receipt");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const found: PayErrors = {
      receipt: receipt ? validateStudentDocument(receipt, "OTHER")?.message : "Add a photo of the receipt",
    };
    setErrors(found);
    if (Object.values(found).some(Boolean)) return;
    const body = new FormData();
    body.append("amount", String(challan.due));
    body.append("reference", reference);
    body.append("receipt", receipt!);
    setPending(true);
    const result = await universityAction("post", `/my/challans/${challan.id}/pay`, body);
    setPending(false);
    if (result.status === "success") {
      toast.success(result.data.message);
      onClose();
    } else {
      setErrors(Object.fromEntries(Object.entries(result.fieldErrors ?? {}).map(([field, messages]) => [field, messages?.[0]])));
      toast.error(result.message);
    }
  }

  return (
    <ClassicModal open onClose={() => !pending && onClose()} title="Report your payment">
      <form onSubmit={submit} noValidate>
        <p className="mb-5 text-sm text-mid-foreground">
          <strong className="text-foreground">{formatRs(challan.due)}</strong> for {period}. An administrator checks the receipt before it&apos;s marked paid.
        </p>
        <FormGroup className="relative">
          <FormLabel htmlFor="pay-receipt" required>
            Receipt photo
          </FormLabel>
          <input
            id="pay-receipt"
            type="file"
            accept={CERTIFICATE_ACCEPT}
            disabled={busy}
            className="peer sr-only"
            onChange={pick}
          />
          <label
            htmlFor="pay-receipt"
            className={cn(
              "flex h-[170px] cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-border bg-muted/40 text-muted-foreground hover:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed",
              errors.receipt && inputErrorClass,
            )}
          >
            {preview ? (
              <img src={preview} alt="Your receipt" className="h-full w-full object-contain" />
            ) : (
              <span className="flex flex-col items-center gap-1 px-4 text-center text-[0.8rem]">
                <FileText className="size-5" aria-hidden />
                {preparing ? "Preparing photo…" : receipt ? receipt.name : "Choose a photo, screenshot or PDF"}
              </span>
            )}
          </label>
          {/* Phones and tablets: straight to the back camera. */}
          <div className="mt-2 hidden pointer-coarse:block">
            <input id="pay-camera" type="file" accept={STUDENT_IMAGE_ACCEPT} capture="environment" disabled={busy} className="peer sr-only" onChange={pick} />
            <label
              htmlFor="pay-camera"
              className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-md border border-border-strong bg-card text-sm font-semibold text-mid-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-60"
            >
              <Camera className="size-4" aria-hidden /> {receipt ? "Take another photo" : "Take a photo"}
            </label>
          </div>
          {receipt ? (
            <FieldHint className="truncate">
              {receipt.name} · {formatFileSize(receipt.size)}. Select it to choose another.
            </FieldHint>
          ) : (
            <FieldHint>Up to 5 MB. The amount, date and transaction number should be readable.</FieldHint>
          )}
          <FieldError>{errors.receipt}</FieldError>
        </FormGroup>
        <FormGroup>
          <FormLabel htmlFor="pay-reference">Transaction number (optional)</FormLabel>
          <Input
            id="pay-reference"
            value={reference}
            maxLength={60}
            autoComplete="off"
            disabled={pending}
            className={cn(errors.reference && inputErrorClass)}
            onChange={(e) => {
              setReference(e.target.value);
              clear("reference");
            }}
          />
          <FieldError>{errors.reference}</FieldError>
        </FormGroup>
        <ModalActions>
          <ClassicButton variant="outline" onClick={onClose} disabled={pending}>
            Cancel
          </ClassicButton>
          <ClassicButton type="submit" disabled={busy}>
            {pending ? "Sending…" : "I've paid"}
          </ClassicButton>
        </ModalActions>
      </form>
    </ClassicModal>
  );
}

// ---- Admin -----------------------------------------------------------------------------

interface AdminChallanProps {
  challan: Challan<AdminPayment>;
  studentName: string;
  period: string;
}

/** What an admin can do next with a challan: check the reported payment, or record cash for an unpaid one. */
export function AdminChallanActions({ challan, studentName, period }: AdminChallanProps) {
  const [open, setOpen] = useState(false);
  const payment = challan.payments.find((p) => p.status === "PENDING");
  if (payment) {
    return (
      <>
        <RowButton kind="edit" icon={SearchCheck} label="Review" aria-label="Review payment" onClick={() => setOpen(true)} />
        {open ? <ReviewPaymentDialog {...{ challan, payment, studentName, period }} onClose={() => setOpen(false)} /> : null}
      </>
    );
  }
  if (challan.status !== "UNPAID") return null;
  return (
    <>
      <RowButton kind="edit" icon={Banknote} label="Record cash" aria-label="Record cash" onClick={() => setOpen(true)} />
      <FormDialog
        open={open}
        onOpenChange={setOpen}
        title="Record cash payment"
        description={`${formatRs(challan.due)} from ${studentName} for ${period}. This marks the challan paid and can't be undone.`}
        submitLabel={`Record ${formatRs(challan.due)}`}
        initialValues={{ paidOn: instituteToday() }}
        fields={[
          { name: "paidOn", label: "Date received", type: "date", required: true },
          { name: "reference", label: "Receipt number", hint: "Optional: the number on the receipt you gave them." },
        ]}
        onSubmit={(values) => universityAction("post", `/challans/${challan.id}/cash`, { ...values, amount: challan.due })}
      />
    </>
  );
}

/** The receipt beside what the student entered, to approve or reject. */
function ReviewPaymentDialog({ challan, payment, studentName, period, onClose }: AdminChallanProps & { payment: AdminPayment; onClose: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [pending, setPending] = useState(false);
  const left = challan.due - payment.amount;

  async function decide(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    if (rejecting && !reason.trim()) return setError("Give the student a reason");
    setPending(true);
    const result = await universityAction("put", `/payments/${payment.id}/${rejecting ? "reject" : "approve"}`, rejecting ? { reason } : undefined);
    setPending(false);
    if (result.status === "success") {
      toast.success(result.data.message);
      onClose();
    } else {
      setError(result.fieldErrors?.reason?.[0]);
      toast.error(result.message);
    }
  }

  const facts: [string, ReactNode][] = [
    ["Student", studentName],
    ["For", period],
    ["Amount", <span className="text-lg font-bold">{formatRs(payment.amount)}</span>],
    ["Transaction number", <span className="break-all font-mono">{payment.reference ?? "Not given"}</span>],
    ["Sent on", moment(payment.createdAt)],
  ];
  return (
    <ClassicModal open onClose={() => !pending && onClose()} title="Review payment" width={940}>
      <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-6 max-[760px]:grid-cols-1">
        <div className="min-w-0">
          {payment.fileName && payment.mimeType && payment.size !== null ? (
            <FilePreview file={{ fileName: payment.fileName, mimeType: payment.mimeType, size: payment.size }} label="Receipt" url={`/api/payments/${payment.id}/receipt`} />
          ) : (
            <p className="rounded-md border border-border bg-muted p-6 text-center text-sm text-muted-foreground">No receipt was sent with this payment.</p>
          )}
        </div>
        <form onSubmit={decide} noValidate className="flex min-w-0 flex-col gap-5">
          <div className="grid grid-cols-2 gap-4">
            {facts.map(([label, value]) => (
              <Fact key={label} label={label}>
                {value}
              </Fact>
            ))}
          </div>
          {payment.usedBefore.length ? (
            <div role="alert" className="rounded-md border border-destructive-border bg-destructive-soft px-[0.9rem] py-[0.7rem] text-sm text-destructive">
              <p className="flex items-center gap-2 font-bold">
                <TriangleAlert className="size-4 shrink-0" aria-hidden /> Transaction number used before
              </p>
              <ul className="mt-1 flex flex-col gap-1">
                {payment.usedBefore.map((other) => (
                  <li key={other.id}>
                    <Link href={`/admin/students/${other.student.id}`} className="font-semibold underline">
                      {other.student.name} ({other.student.rollNo})
                    </Link>
                    , {periodLabel(other.registration)}: {formatRs(other.amount)}, {paymentDay(other)}, {STATUS[other.status].label.toLowerCase()}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {left > 0 ? (
            <p className="text-sm text-mid-foreground">
              The fee changed after this payment. {formatRs(left)} will still be due once it&apos;s approved.
            </p>
          ) : null}
          {rejecting ? (
            <div>
              <FormLabel htmlFor="reject-reason" required>
                Reason for the student
              </FormLabel>
              <Textarea
                id="reject-reason"
                autoFocus
                rows={3}
                maxLength={500}
                value={reason}
                disabled={pending}
                placeholder="e.g. The receipt is unreadable"
                className={cn(error && inputErrorClass)}
                onChange={(e) => {
                  setReason(e.target.value);
                  setError(undefined);
                }}
              />
              <FieldError>{error}</FieldError>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Check that the money reached the account before approving. This can&apos;t be undone.</p>
          )}
          <ModalActions className="mt-0">
            <ClassicButton
              key={rejecting ? "back" : "reject"}
              variant="outline"
              disabled={pending}
              onClick={() => {
                setRejecting(!rejecting);
                setError(undefined);
              }}
            >
              {rejecting ? "Back" : "Reject…"}
            </ClassicButton>
            <ClassicButton type="submit" variant={rejecting ? "danger" : "primary"} disabled={pending}>
              {pending ? "Saving…" : rejecting ? "Reject payment" : "Approve payment"}
            </ClassicButton>
          </ModalActions>
        </form>
      </div>
    </ClassicModal>
  );
}
