import { useState, type FormEvent } from "react";
import { useParams } from "react-router";
import {
  ArrowRightLeft,
  CalendarCheck,
  Check,
  FileText,
  Link2,
  type LucideIcon,
  MapPin,
  MessageCircle,
  Pencil,
  Phone,
  StickyNote,
  Trash2,
  UserRound,
} from "lucide-react";

import { formatDay, instituteToday } from "@portal/shared/sales/dates";
import {
  isManualStage,
  LEAD_SOURCE_LABELS,
  LEAD_STAGE_LABELS,
  LEAD_STAGES,
  type LeadActivityType,
  LOGGED_ACTIVITIES,
  LOGGED_ACTIVITY_LABELS,
  type LoggedActivity,
  type LeadStage,
  whatsappNumber,
} from "@portal/shared/sales/leads";

import { QueryView } from "@/app/route-states";
import {
  ClassicButton,
  ClassicConfirm,
  ClassicModal,
  DetailsField,
  DetailsSection,
  FieldError,
  FormGroup,
  FormLabel,
  ModalActions,
} from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { PageSkeleton } from "@/components/states/skeletons";
import { Card } from "@/components/ui/card";
import { DateTimeText } from "@/components/ui/date-time-text";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { runAction } from "@/features/academics/components/ui";
import { type Lead, type LeadActivity, salesAction, useSalesOptions, useSalesQuery, useSalesUser } from "@/features/sales/api";
import { AdmissionLinkModal } from "@/features/sales/components/admission-link-modal";
import { FollowUpDay, shortProgramme, StagePill } from "@/features/sales/components/lead-display";
import { LeadModal } from "@/features/sales/components/lead-modal";
import { LostModal } from "@/features/sales/components/lost-modal";
import { useRouter } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const PATH: LeadStage[] = LEAD_STAGES.filter((stage) => stage !== "LOST");
const isOpen = (lead: Lead) => lead.stage !== "ADMITTED" && lead.stage !== "LOST";

/** The five steps to admission; the ones people set by hand are buttons. */
function StageSteps({ lead, editable }: { lead: Lead; editable: boolean }) {
  const [saving, setSaving] = useState(false);
  const [losing, setLosing] = useState(false);
  const at = PATH.indexOf(lead.stage);
  const waiting = lead.admissionForm?.status === "SUBMITTED";
  const canMove = editable && lead.stage !== "ADMITTED";

  async function move(stage: LeadStage) {
    setSaving(true);
    await runAction(salesAction("put", `/leads/${lead.id}/stage`, { stage }), `Moved to ${LEAD_STAGE_LABELS[stage]}.`);
    setSaving(false);
  }

  return (
    <Card className="gap-0 p-4">
      <ol className="flex gap-1 max-[640px]:flex-col" aria-label="Stage">
        {PATH.map((stage, i) => {
          const done = at > i || lead.stage === "ADMITTED";
          const current = stage === lead.stage;
          const settable = canMove && !waiting && isManualStage(stage) && !current;
          return (
            <li key={stage} className="min-w-0 flex-1" aria-current={current ? "step" : undefined}>
              <button
                type="button"
                disabled={!settable || saving}
                onClick={() => void move(stage)}
                title={settable ? `Move to ${LEAD_STAGE_LABELS[stage]}` : undefined}
                className={cn(
                  "flex h-10 w-full items-center justify-center gap-1.5 rounded-md border px-2 text-[0.82rem] font-semibold transition-colors",
                  current
                    ? "border-gold bg-gold-soft text-primary"
                    : done
                      ? "border-success-border bg-success-soft text-success"
                      : "border-border bg-muted/50 text-muted-foreground",
                  settable && "hover:border-gold hover:bg-gold-soft hover:text-primary",
                )}
              >
                {done ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                {LEAD_STAGE_LABELS[stage]}
              </button>
            </li>
          );
        })}
      </ol>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[0.8rem] text-muted-foreground">
        <span>
          {lead.stage === "LOST" ? (
            <>
              <strong className="text-destructive">Lost</strong>
              {lead.lostOn ? ` on ${formatDay(lead.lostOn)}` : ""}
              {lead.lostReason ? `: ${lead.lostReason}` : ""}
              {editable ? ". Choose a stage above to reopen it." : ""}
            </>
          ) : lead.stage === "ADMITTED" ? (
            `Admitted${lead.admittedOn ? ` on ${formatDay(lead.admittedOn)}` : ""}`
          ) : waiting ? (
            "The admission form is waiting for an admin's review."
          ) : editable ? (
            "The portal sets Form sent and Admitted itself."
          ) : (
            `Only ${lead.owner?.name ?? "the owner"}, a Sales Lead or an admin can change this lead.`
          )}
        </span>
        {canMove && lead.stage !== "LOST" ? (
          <button type="button" className="font-semibold text-destructive hover:underline" onClick={() => setLosing(true)}>
            Mark as lost
          </button>
        ) : null}
      </div>
      {losing ? <LostModal lead={lead} onClose={() => setLosing(false)} /> : null}
    </Card>
  );
}

/** Logs a call, message, visit or note, and when to follow up next. */
function LogForm({ lead }: { lead: Lead }) {
  const open = isOpen(lead);
  const [type, setType] = useState<LoggedActivity>("CALL");
  const [text, setText] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError("Write a short note");
    setSaving(true);
    // A due follow-up is done once something is logged; a later one stays unless changed.
    const due = lead.nextFollowUpOn && lead.nextFollowUpOn <= instituteToday() && type !== "NOTE";
    const nextFollowUpOn = next || (due ? null : undefined);
    const saved = await runAction(salesAction("post", `/leads/${lead.id}/activities`, { type, text, nextFollowUpOn }), "Saved.");
    setSaving(false);
    if (saved) {
      setText("");
      setNext("");
    }
  }

  return (
    <form onSubmit={submit} className="border-b border-border pb-5">
      <div role="radiogroup" aria-label="What happened" className="mb-3 flex flex-wrap gap-2">
        {LOGGED_ACTIVITIES.map((a) => {
          const Icon = ICONS[a];
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={type === a}
              onClick={() => setType(a)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-[0.35rem] text-[0.8rem] transition-colors",
                type === a ? "border-gold bg-gold-soft font-semibold text-primary" : "border-border bg-card font-medium text-foreground hover:border-border-strong",
              )}
            >
              <Icon className="size-[14px]" aria-hidden /> {LOGGED_ACTIVITY_LABELS[a]}
            </button>
          );
        })}
      </div>
      <Textarea
        aria-label="Note"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError("");
        }}
        maxLength={2000}
        placeholder={type === "NOTE" ? "Write a note…" : "What was discussed?"}
      />
      <FieldError>{error}</FieldError>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        {open ? (
          <div>
            <FormLabel htmlFor="next-follow-up">Next follow-up</FormLabel>
            <Input id="next-follow-up" type="date" min={instituteToday()} value={next} onChange={(e) => setNext(e.target.value)} className="w-[180px]" />
          </div>
        ) : (
          <span />
        )}
        <ClassicButton type="submit" disabled={saving}>
          {saving ? "Saving…" : "Save"}
        </ClassicButton>
      </div>
    </form>
  );
}

const ICONS: Record<LeadActivityType, LucideIcon> = {
  CALL: Phone,
  WHATSAPP: MessageCircle,
  VISIT: MapPin,
  NOTE: StickyNote,
  STAGE: ArrowRightLeft,
  OWNER: UserRound,
  FORM: FileText,
};

function History({ activities }: { activities: LeadActivity[] }) {
  return (
    <ol className="mt-5 flex flex-col gap-4">
      {activities.map((a) => {
        const Icon = ICONS[a.type];
        const logged = a.type in LOGGED_ACTIVITY_LABELS;
        return (
          <li key={a.id} className="flex gap-3">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center rounded-full border",
                logged ? "border-gold-border bg-gold-soft text-primary" : "border-border bg-muted text-muted-foreground",
              )}
            >
              <Icon className="size-[15px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              {logged ? <p className="text-[0.8rem] font-semibold text-foreground">{LOGGED_ACTIVITY_LABELS[a.type as LoggedActivity]}</p> : null}
              <p className={cn("whitespace-pre-wrap text-[0.88rem] [overflow-wrap:anywhere]", logged ? "text-foreground" : "text-mid-foreground")}>{a.text}</p>
              <p className="mt-0.5 text-[0.75rem] text-muted-foreground">
                {a.authorName} · <DateTimeText value={a.createdAt} />
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Where the parent's form stands, and the button that makes its link. */
function AdmissionPanel({ lead, editable }: { lead: Lead; editable: boolean }) {
  const { isAdmin } = useSalesUser();
  const [linking, setLinking] = useState(false);
  const form = lead.admissionForm;
  const expired = form && form.expiresAt < new Date();
  const live = form?.status === "OPEN" || form?.status === "RETURNED";
  return (
    <section className="rounded-[10px] border border-border bg-card px-4 py-[0.9rem] text-[0.86rem] shadow-[0_1px_2px_rgba(23,31,50,.05)]">
      <h3 className="mb-3 text-[0.7rem] font-bold uppercase tracking-[0.05em] text-primary">Admission form</h3>
      {lead.stage === "ADMITTED" ? (
        <p>
          Admitted as a student.{" "}
          {isAdmin && lead.studentId ? (
            <Link href={`/admin/students/${lead.studentId}`} className="font-semibold text-primary underline">
              Open student record
            </Link>
          ) : null}
        </p>
      ) : form?.status === "SUBMITTED" ? (
        <>
          <p>
            Submitted {form.submittedAt ? <DateTimeText value={form.submittedAt} /> : null}. {isAdmin ? "Check it to admit the student." : "An admin will check it."}
          </p>
          {isAdmin ? (
            <Link href={`/sales/admissions/${lead.id}`} className="mt-3 inline-flex rounded-md bg-cta px-4 py-2 text-sm font-bold text-cta-foreground hover:bg-cta-hover">
              Review form
            </Link>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-mid-foreground">
            {!form || form.status === "CANCELLED"
              ? "Send the family a private link to fill in the student's details and documents."
              : expired
                ? "The link has expired. Create a new one to continue."
                : form.status === "RETURNED" && form.correctionNote
                  ? "Sent back for corrections. The family's link works again."
                  : "Waiting for the family to fill in the form."}
          </p>
          {form?.status === "RETURNED" && form.correctionNote ? (
            <p className="mt-2 rounded-md border border-warning-border bg-warning-soft px-3 py-2 text-warning [overflow-wrap:anywhere]">{form.correctionNote}</p>
          ) : null}
          {live && !expired ? (
            <p className="mt-2 text-[0.78rem] text-muted-foreground">
              Link works until <DateTimeText value={form.expiresAt} />
            </p>
          ) : null}
          {editable && lead.stage !== "LOST" ? (
            <ClassicButton className="mt-3" variant={live && !expired ? "outline" : "primary"} onClick={() => setLinking(true)}>
              <Link2 className="size-4" /> {live ? "Create a new link" : "Create admission link"}
            </ClassicButton>
          ) : null}
        </>
      )}
      {linking ? <AdmissionLinkModal lead={lead} onClose={() => setLinking(false)} /> : null}
    </section>
  );
}

function ReassignModal({ lead, onClose }: { lead: Lead; onClose: () => void }) {
  const team = useSalesOptions().team.filter((t) => t.assignable && t.id !== lead.owner?.id);
  const [ownerId, setOwnerId] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <ClassicModal open onClose={onClose} title="Reassign Lead" width={420}>
      <FormGroup>
        <FormLabel htmlFor="new-owner">New owner</FormLabel>
        <Select id="new-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
          <option value="">Select a team member…</option>
          {team.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      </FormGroup>
      <ModalActions>
        <ClassicButton variant="outline" onClick={onClose}>
          Cancel
        </ClassicButton>
        <ClassicButton
          disabled={!ownerId || saving}
          onClick={async () => {
            setSaving(true);
            const saved = await runAction(salesAction("put", `/leads/${lead.id}/owner`, { ownerId }));
            setSaving(false);
            if (saved) onClose();
          }}
        >
          Reassign
        </ClassicButton>
      </ModalActions>
    </ClassicModal>
  );
}

export default function LeadPage() {
  const { id } = useParams();
  const query = useSalesQuery<{ lead: Lead; activities: LeadActivity[] }>(`/leads/${id}`);
  const { programmes } = useSalesOptions();
  const { canEdit, isAdmin, manages } = useSalesUser();
  const router = useRouter();
  const [dialog, setDialog] = useState<"edit" | "reassign" | "delete" | null>(null);
  const [deleting, setDeleting] = useState(false);

  return (
    <QueryView
      query={query}
      loading={
        <PageContainer>
          <PageSkeleton />
        </PageContainer>
      }
    >
      {({ lead, activities }) => {
        const editable = canEdit(lead);
        const programme = programmes.find((p) => p.key === lead.programme)?.label;
        return (
          <PageContainer className="gap-4">
            <SectionHeader
              title={lead.studentName}
              description={`Enquired ${formatDay(lead.enquiredOn)} · ${LEAD_SOURCE_LABELS[lead.source]} · Owner: ${lead.owner?.name ?? "none"}`}
              breadcrumbs={[{ label: "Sales Leads", href: "/sales/leads" }, { label: lead.studentName }]}
              breadcrumbsHomeHref="/sales"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  {editable ? (
                    <ClassicButton variant="outline" onClick={() => setDialog("edit")}>
                      <Pencil className="size-4" /> Edit
                    </ClassicButton>
                  ) : null}
                  {manages ? (
                    <ClassicButton variant="outline" onClick={() => setDialog("reassign")}>
                      <UserRound className="size-4" /> Reassign
                    </ClassicButton>
                  ) : null}
                  {isAdmin ? (
                    <ClassicButton variant="outline" onClick={() => setDialog("delete")} aria-label="Delete lead" className="text-destructive">
                      <Trash2 className="size-4" />
                    </ClassicButton>
                  ) : null}
                </div>
              }
            />
            <StageSteps lead={lead} editable={editable} />

            <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-4 max-[1100px]:grid-cols-1">
              <div className="flex flex-col gap-4 max-[1100px]:order-first min-[1101px]:order-last">
                <section className="rounded-[10px] border border-border bg-card px-4 py-[0.9rem] shadow-[0_1px_2px_rgba(23,31,50,.05)]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[1.05rem] font-bold text-foreground">{lead.phone}</span>
                    <StagePill stage={lead.stage} />
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className={contactButton}>
                      <Phone className="size-4" aria-hidden /> Call
                    </a>
                    <a href={`https://wa.me/${whatsappNumber(lead.phone)}`} target="_blank" rel="noopener noreferrer" className={contactButton}>
                      <MessageCircle className="size-4" aria-hidden /> WhatsApp
                    </a>
                  </div>
                  {isOpen(lead) ? (
                    <p className="mt-3 flex items-center gap-2 text-[0.82rem] text-muted-foreground">
                      <CalendarCheck className="size-4" aria-hidden /> Follow-up:{" "}
                      {lead.nextFollowUpOn ? <FollowUpDay day={lead.nextFollowUpOn} className="[&_svg]:hidden" /> : "not planned"}
                    </p>
                  ) : null}
                </section>
                <AdmissionPanel lead={lead} editable={editable} />
                <DetailsSection title="Details">
                  <DetailsField label="Contact person" value={lead.contactName} />
                  <DetailsField label="Relationship" value={lead.contactRelationship} />
                  <DetailsField label="Email" value={lead.email} wide />
                  <DetailsField label="Programme of interest" value={programme ? shortProgramme(programme) : lead.programme} wide />
                  <DetailsField label="Notes" value={lead.notes ? <span className="whitespace-pre-wrap">{lead.notes}</span> : null} wide />
                </DetailsSection>
              </div>
              <Card className="gap-0 p-5 max-[560px]:p-4">
                <h2 className="mb-4 font-heading text-base font-bold">Activity</h2>
                {editable ? <LogForm lead={lead} /> : null}
                <History activities={activities} />
              </Card>
            </div>

            {dialog === "edit" ? <LeadModal lead={lead} onClose={() => setDialog(null)} /> : null}
            {dialog === "reassign" ? <ReassignModal lead={lead} onClose={() => setDialog(null)} /> : null}
            <ClassicConfirm
              open={dialog === "delete"}
              title="Delete Lead"
              message={
                lead.studentId
                  ? `Delete the lead "${lead.studentName}" and its history? The student record stays, but the sales figures no longer count this admission.`
                  : `Delete "${lead.studentName}", its history and any documents the family sent? This cannot be undone.`
              }
              pending={deleting}
              onCancel={() => setDialog(null)}
              onConfirm={async () => {
                setDeleting(true);
                // Leave first: this page's lead is about to be gone.
                const result = await runAction(
                  salesAction("delete", `/leads/${lead.id}`).then((r) => {
                    if (r.status === "success") router.replace("/sales/leads");
                    return r;
                  }),
                );
                setDeleting(false);
                if (!result) setDialog(null);
              }}
            />
          </PageContainer>
        );
      }}
    </QueryView>
  );
}

const contactButton =
  "inline-flex items-center justify-center gap-2 rounded-md border border-border-strong bg-card px-3 py-2 text-sm font-semibold text-mid-foreground transition-colors hover:border-gold hover:bg-gold-soft hover:text-primary";
