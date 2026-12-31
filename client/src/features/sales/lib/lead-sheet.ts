import { instituteToday, isDay } from "@portal/shared/sales/dates";
import { CONTACT_RELATIONSHIPS, LEAD_SOURCE_LABELS, LEAD_SOURCES, LEAD_STAGE_LABELS } from "@portal/shared/sales/leads";

import { apiGet } from "@/lib/api";

import type { Lead, SalesOptions } from "../api";
import { shortProgramme } from "../components/lead-display";
import type { Sheet } from "./xlsx";

/** Lead lists as spreadsheets. The Excel code itself loads only when it's used. */
const loadXlsx = () => import("./xlsx");

/** Columns people fill in; exports carry them too, so an exported file can be imported elsewhere. */
const COLUMNS = {
  studentName: "Student name",
  phone: "Phone",
  source: "Source",
  enquiredOn: "Enquiry date",
  contactName: "Contact person",
  contactRelationship: "Relationship",
  email: "Email",
  programme: "Programme",
  notes: "Notes",
} as const;
type Column = keyof typeof COLUMNS;
const COLUMN_KEYS = Object.keys(COLUMNS) as Column[];
const WIDTHS: Record<Column, number> = {
  studentName: 24,
  phone: 18,
  source: 14,
  enquiredOn: 14,
  contactName: 22,
  contactRelationship: 14,
  email: 26,
  programme: 38,
  notes: 40,
};

type Programmes = SalesOptions["programmes"];

function download(bytes: Uint8Array<ArrayBuffer>, name: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadTemplate(programmes: Programmes) {
  const { writeXlsx } = await loadXlsx();
  const lists = [
    ["Sources", ...LEAD_SOURCES.map((s) => LEAD_SOURCE_LABELS[s])],
    ["Relationships", ...CONTACT_RELATIONSHIPS],
    ["Programmes", ...programmes.map((p) => shortProgramme(p.label))],
  ];
  const options: Sheet = {
    name: "Options",
    rows: Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, r) => lists.map((l) => l[r] ?? null)),
    widths: [18, 18, 44],
  };
  const range = (list: number) => `Options!$${"ABC"[list]}$2:$${"ABC"[list]}$${Math.max(2, lists[list].length)}`;
  const at = (column: Column) => COLUMN_KEYS.indexOf(column);
  download(
    writeXlsx([
      {
        name: "Leads",
        rows: [COLUMN_KEYS.map((c) => COLUMNS[c])],
        widths: COLUMN_KEYS.map((c) => WIDTHS[c]),
        dropdowns: { [at("source")]: range(0), [at("contactRelationship")]: range(1), [at("programme")]: range(2) },
      },
      options,
    ]),
    "leads-template.xlsx",
  );
}

/** Downloads the leads matching the filters; returns how many. */
export async function exportLeads(filters: string, programmes: Programmes): Promise<number> {
  const [{ leads }, { writeXlsx }] = await Promise.all([apiGet<{ leads: Lead[] }>(`/sales/leads/export${filters}`), loadXlsx()]);
  const day = (value: string | null) => (value ? { day: value } : null);
  const programme = (key: string | null) => {
    const label = programmes.find((p) => p.key === key)?.label;
    return label ? shortProgramme(label) : key;
  };
  const rows: Sheet["rows"] = [
    [...COLUMN_KEYS.map((c) => COLUMNS[c]), "Stage", "Owner", "Next follow-up", "Admitted on", "Lost on", "Lost reason"],
    ...leads.map((l) => [
      l.studentName,
      l.phone,
      LEAD_SOURCE_LABELS[l.source],
      day(l.enquiredOn),
      l.contactName,
      l.contactRelationship,
      l.email,
      programme(l.programme),
      l.notes,
      LEAD_STAGE_LABELS[l.stage],
      l.owner?.name ?? null,
      day(l.nextFollowUpOn),
      day(l.admittedOn),
      day(l.lostOn),
      l.lostReason,
    ]),
  ];
  download(writeXlsx([{ name: "Leads", rows, widths: [...COLUMN_KEYS.map((c) => WIDTHS[c]), 12, 20, 15, 14, 14, 24] }]), `leads-${instituteToday()}.xlsx`);
  return leads.length;
}

const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Other headings people use for the same columns. */
const ALIASES: Record<string, Column> = {
  name: "studentName",
  student: "studentName",
  phoneno: "phone",
  phonenumber: "phone",
  mobile: "phone",
  contactno: "phone",
  contactnumber: "phone",
  date: "enquiredOn",
  enquired: "enquiredOn",
  parentname: "contactName",
  guardianname: "contactName",
  relationshiptostudent: "contactRelationship",
  programmeofinterest: "programme",
  program: "programme",
  leadsource: "source",
};

/** "29/12/2026", "29-12-2026", "2026-12-29", "29 Dec 2026" or an Excel date, as YYYY-MM-DD; else the text as typed, for the error. */
function toDay(text: string, serialToDay: (serial: number) => string): string {
  if (/^\d{5}(\.\d+)?$/.test(text)) return serialToDay(Number(text));
  const parts = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  const day = parts ? `${parts[3]}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}` : text;
  if (isDay(day)) return day;
  const named = /^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -](\d{4})$/i.exec(text);
  if (named) {
    const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(named[2].toLowerCase()) + 1;
    return `${named[3]}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  }
  return text;
}

export interface SheetLeads {
  rows: Record<string, string>[];
  /** Excel's own row numbers, matching `rows`. */
  numbers: number[];
}

/** Reads a filled-in spreadsheet into rows for the server to check. Throws an Error with a message for the person. */
export async function readLeads(file: File, programmes: Programmes): Promise<SheetLeads> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Choose an Excel file ending in .xlsx. In Excel, use Save As → Excel Workbook.");
  if (file.size > 10 * 1024 * 1024) throw new Error("The file is larger than 10MB.");
  const { readXlsx, serialToDay } = await loadXlsx();
  let sheet;
  try {
    sheet = readXlsx(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error("This file couldn't be read. Open it in Excel and save it again as an Excel Workbook (.xlsx).");
  }
  const headings = new Map(COLUMN_KEYS.map((c) => [plain(COLUMNS[c]), c]));
  const columns = (sheet[0]?.cells ?? []).map((text) => headings.get(plain(text)) ?? ALIASES[plain(text)]);
  const missing = (["studentName", "phone", "source", "enquiredOn"] as const).filter((c) => !columns.includes(c));
  if (missing.length) throw new Error(`The first row must have these headings: ${missing.map((c) => COLUMNS[c]).join(", ")}. Download the template to start.`);

  const sources = new Map(LEAD_SOURCES.flatMap((s) => [[plain(s), s], [plain(LEAD_SOURCE_LABELS[s]), s]]));
  const programmeKeys = new Map(programmes.flatMap((p) => [[plain(p.key), p.key], [plain(p.label), p.key], [plain(shortProgramme(p.label)), p.key]]));
  const body = sheet.slice(1);
  const rows = body.map(({ cells }) => {
    const row: Record<string, string> = {};
    // The first of two columns with the same meaning wins.
    columns.forEach((column, i) => {
      if (column && !row[column]) row[column] = cells[i] ?? "";
    });
    row.source = sources.get(plain(row.source)) ?? row.source;
    row.enquiredOn = toDay(row.enquiredOn, serialToDay);
    if (row.programme) row.programme = programmeKeys.get(plain(row.programme)) ?? row.programme;
    if (/^(the )?student$/i.test(row.contactRelationship?.trim() ?? "")) row.contactRelationship = "Self";
    // Excel drops the leading 0 of a number typed as a number.
    if (/^3\d{9}$/.test(row.phone)) row.phone = `0${row.phone}`;
    return row;
  });
  return { rows, numbers: body.map((r) => r.number) };
}
