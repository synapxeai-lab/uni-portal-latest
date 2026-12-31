import { useState } from "react";
import { createPortal } from "react-dom";
import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { Lock, Phone } from "lucide-react";
import { toast } from "sonner";

import { isManualStage, LEAD_STAGE_LABELS, type LeadStage, MANUAL_STAGES } from "@portal/shared/sales/leads";

import { ActionMenu, ActionMenuItem } from "@/components/classic/classic";
import Link from "@/components/ui/link";
import { runAction } from "@/features/academics/components/ui";
import { cn } from "@/lib/utils";

import { type Lead, type LeadBoard, salesAction, useSalesUser } from "../api";
import { FollowUpDay } from "./lead-display";
import { LostModal } from "./lost-modal";

/** Stages this lead can be moved to by hand, from where it is now. */
const targetsOf = (lead: Lead): LeadStage[] =>
  lead.stage === "ADMITTED"
    ? []
    : lead.admissionForm?.status === "SUBMITTED"
      ? ["LOST"]
      : MANUAL_STAGES.filter((stage) => stage !== lead.stage);

/** Why this lead can't go to that stage; null when it can. */
function refusal(lead: Lead, stage: LeadStage, editable: boolean): string | null {
  if (!editable) return `This is ${lead.owner ? `${lead.owner.name}'s` : "nobody's"} lead. Only its owner, a Sales Lead or an admin can move it.`;
  if (lead.stage === "ADMITTED") return `${lead.studentName} is already admitted.`;
  if (stage === "FORM_SENT") return "To move a lead to Form sent, open it and create the admission link.";
  if (stage === "ADMITTED") return "A lead moves to Admitted when an admin approves its admission form.";
  return targetsOf(lead).includes(stage) ? null : "The admission form is waiting for an admin's review.";
}

const CARD = "rounded-lg border border-border bg-card p-3 xl:p-2.5 shadow-[0_1px_2px_rgba(23,31,50,.05)]";

function CardBody({ lead, menu }: { lead: Lead; menu?: React.ReactNode }) {
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/sales/leads/${lead.id}`}
          draggable={false}
          className="min-w-0 text-[0.88rem] font-semibold text-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline"
        >
          {lead.studentName}
        </Link>
        {menu}
      </div>
      <p className="mt-1 flex items-center gap-1 whitespace-nowrap text-[0.78rem] text-muted-foreground">
        <Phone className="size-3 shrink-0" aria-hidden /> {lead.phone}
      </p>
      {lead.stage === "FORM_SENT" && lead.admissionForm ? (
        <p className="mt-1 text-[0.75rem] font-medium text-warning">
          {lead.admissionForm.status === "SUBMITTED"
            ? "Waiting for admin review"
            : lead.admissionForm.correctionNote
              ? "Corrections needed"
              : "Waiting for the family"}
        </p>
      ) : null}
      {lead.stage === "LOST" && lead.lostReason ? <p className="mt-1 text-[0.75rem] text-muted-foreground">{lead.lostReason}</p> : null}
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="min-w-0 truncate text-[0.74rem] text-muted-foreground">{lead.owner?.name ?? "No owner"}</span>
        <FollowUpDay day={lead.nextFollowUpOn} className="text-[0.74rem]" />
      </div>
    </>
  );
}

function LeadCard({ lead, editable, onMove }: { lead: Lead; editable: boolean; onMove: (lead: Lead, stage: LeadStage) => void }) {
  const targets = editable ? targetsOf(lead) : [];
  const { setNodeRef, listeners, isDragging } = useDraggable({ id: lead.id, data: { lead } });
  return (
    <li ref={setNodeRef} {...listeners} className={cn(CARD, "touch-manipulation select-none", editable ? "cursor-grab" : "cursor-not-allowed bg-card/60", isDragging && "opacity-40")}>
      <CardBody
        lead={lead}
        menu={
          targets.length > 0 ? (
            <ActionMenu label={`Move ${lead.studentName}`}>
              {targets.map((stage) => (
                <ActionMenuItem key={stage} danger={stage === "LOST"} onSelect={() => onMove(lead, stage)}>
                  {stage === "LOST" ? "Mark as Lost" : `Move to ${LEAD_STAGE_LABELS[stage]}`}
                </ActionMenuItem>
              ))}
            </ActionMenu>
          ) : !editable ? (
            <span title={`Only ${lead.owner?.name ?? "the owner"}, a Sales Lead or an admin can move this lead`} className="mt-1 shrink-0 text-muted-foreground">
              <Lock className="size-[14px]" aria-hidden />
              <span className="sr-only">Locked: a colleague's lead</span>
            </span>
          ) : null
        }
      />
    </li>
  );
}

function Column({
  stage,
  count,
  dragging,
  accepts,
  shown,
  children,
}: {
  stage: LeadStage;
  count: number;
  dragging: Lead | null;
  accepts: boolean;
  shown: number;
  children: React.ReactNode;
}) {
  // Every column takes the drop, so a refused one can say why.
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section
      ref={setNodeRef}
      aria-label={`${LEAD_STAGE_LABELS[stage]}, ${count}`}
      className={cn(
        "flex w-[250px] shrink-0 flex-col rounded-xl border border-border bg-muted/60 transition-colors xl:w-auto xl:min-w-[160px] xl:flex-1",
        accepts && "border-dashed border-gold",
        isOver && accepts && "bg-gold-soft",
        dragging && !accepts && dragging.stage !== stage && "opacity-50",
      )}
    >
      <h2 className="flex items-center justify-between gap-1 whitespace-nowrap px-3 pb-2 pt-3 text-[0.74rem] font-bold uppercase tracking-[0.03em] text-mid-foreground">
        {LEAD_STAGE_LABELS[stage]}
        <span className="rounded-full bg-card px-2 py-[0.1rem] text-[0.72rem] text-muted-foreground">{count}</span>
      </h2>
      <ul className="flex min-h-[120px] flex-1 flex-col gap-2 px-2 pb-3">{children}</ul>
      {count > shown ? <p className="px-3 pb-3 text-[0.74rem] text-muted-foreground">Showing the latest {shown}. Use the list for the rest.</p> : null}
    </section>
  );
}

/**
 * One column per stage. Cards are dragged with a mouse, or by holding on a
 * touch screen; each card's menu does the same without dragging. The portal
 * sets "Form sent" and "Admitted" itself, so nothing can be dropped there.
 */
export function LeadsBoard({ board }: { board: LeadBoard }) {
  const { canEdit, manages } = useSalesUser();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // Held for a moment first, so swiping still scrolls the page and the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const [dragging, setDragging] = useState<Lead | null>(null);
  const [losing, setLosing] = useState<Lead | null>(null);
  // Where cards were just dropped, until the refreshed board arrives.
  const [moves, setMoves] = useState<Record<number, LeadStage>>({});

  async function move(lead: Lead, stage: LeadStage) {
    if (!isManualStage(stage)) return;
    if (stage === "LOST") return setLosing(lead);
    setMoves((prev) => ({ ...prev, [lead.id]: stage }));
    await runAction(salesAction("put", `/leads/${lead.id}/stage`, { stage }), `${lead.studentName} moved to ${LEAD_STAGE_LABELS[stage]}.`);
    setMoves(({ [lead.id]: _done, ...rest }) => rest);
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(null);
    const lead = active.data.current?.lead as Lead | undefined;
    if (!lead || !over || over.id === lead.stage) return;
    const stage = over.id as LeadStage;
    const reason = refusal(lead, stage, canEdit(lead));
    if (reason) toast.error(reason);
    else void move(lead, stage);
  }

  const leads = board.columns.flatMap((c) => c.leads);
  const stageOf = (lead: Lead) => moves[lead.id] ?? lead.stage;

  return (
    <>
      {!manages ? (
        <p className="flex items-center gap-1.5 text-[0.8rem] text-muted-foreground">
          <Lock className="size-[13px] shrink-0" aria-hidden /> You can move your own leads. Locked cards belong to a colleague.
        </p>
      ) : null}
      <DndContext
        sensors={sensors}
        // The column under the pointer, not the one the card overlaps most.
        collisionDetection={pointerWithin}
        onDragStart={({ active }) => setDragging((active.data.current?.lead as Lead) ?? null)}
        onDragCancel={() => setDragging(null)}
        onDragEnd={onDragEnd}
      >
        <div className="-mx-1 flex items-stretch gap-3 overflow-x-auto px-1 pb-3">
          {board.columns.map(({ stage }) => {
            const cards = leads.filter((l) => stageOf(l) === stage);
            const moved = leads.reduce((n, l) => n + (stageOf(l) === l.stage ? 0 : stageOf(l) === stage ? 1 : l.stage === stage ? -1 : 0), 0);
            return (
              <Column
                key={stage}
                accepts={Boolean(dragging && !refusal(dragging, stage, canEdit(dragging)))}
                stage={stage}
                count={board.stages[stage] + moved}
                shown={cards.length}
                dragging={dragging}
              >
                {cards.map((lead) => (
                  <LeadCard key={lead.id} lead={lead} editable={canEdit(lead)} onMove={(l, s) => void move(l, s)} />
                ))}
              </Column>
            );
          })}
        </div>
        {/* In <body>: the page's fade-in would otherwise offset the card from the pointer. */}
        {createPortal(
          <DragOverlay dropAnimation={null}>
            {dragging ? (
              <div className={cn(CARD, "rotate-2 cursor-grabbing shadow-lg")}>
                <CardBody lead={dragging} />
              </div>
            ) : null}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
      {losing ? <LostModal lead={losing} onClose={() => setLosing(null)} /> : null}
    </>
  );
}
