import { CalendarClock } from "lucide-react";

import { formatNearDay, instituteToday } from "@portal/shared/sales/dates";
import { LEAD_STAGE_LABELS, type LeadStage } from "@portal/shared/sales/leads";

import { type PillTone, StatusPill } from "@/components/classic/classic";
import { cn } from "@/lib/utils";

const STAGE_TONES: Record<LeadStage, PillTone> = {
  NEW: "muted",
  CONTACTED: "primary",
  VISITED: "primary",
  FORM_SENT: "warning",
  ADMITTED: "success",
  LOST: "error",
};

export const StagePill = ({ stage }: { stage: LeadStage }) => <StatusPill tone={STAGE_TONES[stage]}>{LEAD_STAGE_LABELS[stage]}</StatusPill>;

/** The next follow-up day, flagged when it's today or already past. */
export function FollowUpDay({ day, className }: { day: string | null; className?: string }) {
  if (!day) return null;
  const today = instituteToday();
  const overdue = day < today;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap text-[0.78rem]",
        overdue ? "font-semibold text-destructive" : day === today ? "font-semibold text-warning" : "text-muted-foreground",
        className,
      )}
    >
      <CalendarClock className="size-[13px] shrink-0" aria-hidden />
      {overdue ? `Overdue · ${formatNearDay(day, today)}` : day === today ? "Today" : formatNearDay(day, today)}
    </span>
  );
}

/** "Tourism & Hospitality Management Programmes" -> "Tourism & Hospitality Management". */
export const shortProgramme = (label: string) => label.replace(/ Programmes?$/i, "");

export const percent = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "—");
