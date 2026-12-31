import { addDays, dateToDay, dayToDate, instituteToday } from "../sales/dates";

/** A program (ABS, DTM...) sits under a main programme (CPD, Tourism...) and holds the courses. */

export const PROGRAM_TYPES = ["AWARD", "CERTIFICATE", "DIPLOMA"] as const;
export type ProgramType = (typeof PROGRAM_TYPES)[number];
export const PROGRAM_TYPE_LABELS: Record<ProgramType, string> = {
  AWARD: "Award",
  CERTIFICATE: "Certificate",
  DIPLOMA: "Diploma",
};

export const DURATION_UNITS = ["WEEKS", "MONTHS"] as const;
export type DurationUnit = (typeof DURATION_UNITS)[number];
export const DURATION_UNIT_LABELS: Record<DurationUnit, string> = { WEEKS: "Weeks", MONTHS: "Months" };
export const MAX_DURATION = 60;

/** "6 weeks", "1 month" */
export const formatDuration = (count: number, unit: DurationUnit) =>
  `${count} ${DURATION_UNIT_LABELS[unit].toLowerCase().slice(0, count === 1 ? -1 : undefined)}`;

/** The last day of a program that starts on `start`: 4 Jan + 6 weeks = 14 Feb; 1 Jan + 4 months = 30 Apr. */
export function endOfDuration(start: string, count: number, unit: DurationUnit): string {
  if (unit === "WEEKS") return addDays(start, count * 7 - 1);
  const date = dayToDate(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  // 31 Jan + 1 month has no 31 Feb: it ends on the month's last day.
  if (day > lastDay) return dateToDay(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), lastDay)));
  date.setUTCDate(day);
  return addDays(dateToDay(date), -1);
}

/** Initials of a program's name, as its code: "Level 2 Award in Barista Skills" -> "ABS". */
export const suggestProgramCode = (name: string) =>
  name
    .replace(/\blevel\s+\d+\b/gi, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !/^(in|of|and|the|for|a|an)$/i.test(word))
    .map((word) => word[0].toUpperCase())
    .join("")
    .slice(0, 8);

// ---- Batches: one run of a program, e.g. 2027-ABS-01 ----

export type BatchStatus = "UPCOMING" | "RUNNING" | "FINISHED";
export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = { UPCOMING: "Upcoming", RUNNING: "Running", FINISHED: "Finished" };

export const batchStatus = (startsOn: string, endsOn: string, today = instituteToday()): BatchStatus =>
  today < startsOn ? "UPCOMING" : today > endsOn ? "FINISHED" : "RUNNING";

/** The year it starts and the program's code: "2027-ABS". The portal adds the number. */
export const batchPrefix = (startsOn: string, programCode: string) =>
  `${startsOn.slice(0, 4)}-${programCode.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "")}`;

/** The last day to register, unless the admin picks another: the day the batch starts, but at least a week from now. */
export function defaultRegisterBy(startsOn: string, endsOn: string, today = instituteToday()): string {
  const week = addDays(today, 7);
  const day = startsOn > week ? startsOn : week;
  return endsOn && day > endsOn ? endsOn : day;
}
