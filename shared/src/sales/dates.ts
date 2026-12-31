// Leads are counted by calendar day in the institute's own time zone, wherever
// the person looking at the numbers is. Days are "YYYY-MM-DD" strings, which
// also compare and sort correctly as text.

export const INSTITUTE_TIME_ZONE = "Asia/Karachi";

export function instituteToday(now = new Date()): string {
  // en-CA writes dates as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone: INSTITUTE_TIME_ZONE }).format(now);
}

/** Midnight UTC of a day: how @db.Date columns are read and written. */
export const dayToDate = (day: string) => new Date(`${day}T00:00:00Z`);
export const dateToDay = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, days: number): string {
  const date = dayToDate(day);
  date.setUTCDate(date.getUTCDate() + days);
  return dateToDay(date);
}

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dayToDate(value);
  return !Number.isNaN(date.getTime()) && dateToDay(date) === value;
}

/** The Monday of the day's week. */
export const startOfWeek = (day: string) => addDays(day, -((dayToDate(day).getUTCDay() + 6) % 7));
export const startOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
export const startOfNextMonth = (day: string) => startOfMonth(addDays(startOfMonth(day), 31));

/** "29 Dec 2026" */
export const formatDay = (day: string) =>
  dayToDate(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** "29 Dec", with the year only when it isn't this one. */
export const formatNearDay = (day: string, today = instituteToday()) =>
  day.slice(0, 4) === today.slice(0, 4)
    ? dayToDate(day).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })
    : formatDay(day);
/** "December 2026" */
export const formatMonth = (day: string) =>
  dayToDate(day).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
