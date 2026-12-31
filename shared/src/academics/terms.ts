/**
 * What a registration is for: a calendar term every program shares (FALL
 * 2026), or one batch of a program, whose name then takes the term's place.
 */
export interface Period {
  semester: string;
  year: number;
}

const TERM_RANK: Record<string, number> = { SPRING: 0, SUMMER: 1, FALL: 2 };

export const isTerm = (semester: string) => semester in TERM_RANK;

/** "Fall 2026" or "Batch 2027-ABS-01" */
export const periodLabel = ({ semester, year }: Period) =>
  isTerm(semester) ? `${semester.charAt(0)}${semester.slice(1).toLowerCase()} ${year}` : `Batch ${semester}`;

/** Oldest first. */
export const comparePeriods = (a: Period, b: Period) =>
  a.year - b.year || (TERM_RANK[a.semester] ?? 3) - (TERM_RANK[b.semester] ?? 3) || a.semester.localeCompare(b.semester);
