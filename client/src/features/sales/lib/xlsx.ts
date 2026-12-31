import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

/**
 * Just enough of the .xlsx format (a zip of XML files) for lead lists: the
 * first sheet's cells as text, and simple tables with a bold header row.
 * Text cells are written as text, so nothing in them can run as a formula.
 */

export interface Sheet {
  name: string;
  /** The first row is the header. Dates are written as real Excel dates. */
  rows: (string | { day: string } | null)[][];
  widths: number[];
  /** Drop-downs: column index -> the range its values come from. */
  dropdowns?: Record<number, string>;
}

const MAX_UNZIPPED_BYTES = 40 * 1024 * 1024;
const DAY_MS = 86_400_000;
// Excel counts days from 30 December 1899.
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);

/** An Excel day number as "YYYY-MM-DD". */
export const serialToDay = (serial: number) => new Date(EXCEL_EPOCH + Math.floor(serial) * DAY_MS).toISOString().slice(0, 10);
const dayToSerial = (day: string) => (Date.parse(`${day}T00:00:00Z`) - EXCEL_EPOCH) / DAY_MS;

const columnName = (index: number): string => (index >= 26 ? columnName(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));
const columnIndex = (ref: string) => [...ref.replace(/\d+$/, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

const escapeXml = (text: string) =>
  text
    // Characters XML can't hold at all.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";

function sheetXml({ rows, widths, dropdowns = {} }: Sheet): string {
  const cell = (value: Sheet["rows"][number][number], r: number, c: number) => {
    if (value === null || value === "") return "";
    const ref = `${columnName(c)}${r + 1}`;
    if (typeof value === "object") return `<c r="${ref}" s="2"><v>${dayToSerial(value.day)}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${r === 0 ? ' s="1"' : ""}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  };
  const lists = Object.entries(dropdowns);
  return `${HEAD}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")}</cols><sheetData>${rows
    .map((row, r) => `<row r="${r + 1}">${row.map((v, c) => cell(v, r, c)).join("")}</row>`)
    .join("")}</sheetData>${
    lists.length
      ? `<dataValidations count="${lists.length}">${lists
          .map(([c, range]) => {
            const column = columnName(Number(c));
            return `<dataValidation type="list" allowBlank="1" sqref="${column}2:${column}501"><formula1>${escapeXml(range)}</formula1></dataValidation>`;
          })
          .join("")}</dataValidations>`
      : ""
  }</worksheet>`;
}

export function writeXlsx(sheets: Sheet[]): Uint8Array<ArrayBuffer> {
  const files: Record<string, string> = {
    "[Content_Types].xml": `<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets
      .map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
      .join("")}</Types>`,
    "_rels/.rels": `<Relationships xmlns="${PACKAGE}/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<workbook xmlns="${MAIN}" xmlns:r="${RELS}"><sheets>${sheets
      .map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships xmlns="${PACKAGE}/relationships">${sheets
      .map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
      .join("")}<Relationship Id="rId${sheets.length + 1}" Type="${RELS}/styles" Target="styles.xml"/></Relationships>`,
    // Styles: 0 plain, 1 bold (header), 2 date.
    "xl/styles.xml": `<styleSheet xmlns="${MAIN}"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd\\ mmm\\ yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ...Object.fromEntries(sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)])),
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([path, xml]) => [path, strToU8(xml.startsWith("<?xml") ? xml : HEAD + xml)])));
}

export interface ParsedRow {
  /** The row's number as Excel shows it. */
  number: number;
  /** Cell text by column; numbers (and so dates) keep their raw value. */
  cells: string[];
}

/** The first sheet's rows, leaving out empty ones. Throws on anything that isn't an .xlsx file. */
export function readXlsx(bytes: Uint8Array): ParsedRow[] {
  let total = 0;
  const files = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      const wanted = /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(name);
      if (wanted && (total += originalSize) > MAX_UNZIPPED_BYTES) throw new Error("The file is too large.");
      return wanted;
    },
  });
  const parse = (path: string) => {
    if (!files[path]) return null;
    const document = new DOMParser().parseFromString(strFromU8(files[path]), "application/xml");
    if (document.querySelector("parsererror")) throw new Error("The file is damaged.");
    return document;
  };
  const all = (node: Document | Element, tag: string) => [...node.getElementsByTagNameNS("*", tag)];
  // Text of a cell or shared string; <rPh> holds pronunciation hints, not text.
  const textOf = (node: Element) =>
    all(node, "t")
      .filter((t) => t.parentElement?.localName !== "rPh")
      .map((t) => t.textContent ?? "")
      .join("");

  const workbook = parse("xl/workbook.xml");
  const first = workbook && all(workbook, "sheet")[0];
  const relationId = first?.getAttributeNS(RELS, "id") ?? first?.getAttribute("r:id");
  const relations = parse("xl/_rels/workbook.xml.rels");
  const target = relations && all(relations, "Relationship").find((r) => r.getAttribute("Id") === relationId)?.getAttribute("Target");
  const sheet = target ? parse(target.startsWith("/") ? target.slice(1) : `xl/${target}`) : null;
  if (!workbook || !sheet) throw new Error("Not an Excel workbook.");

  // Old Mac workbooks count days from 1904.
  const dayOffset = /^(1|true)$/.test(all(workbook, "workbookPr")[0]?.getAttribute("date1904") ?? "") ? 1462 : 0;
  const sharedDocument = parse("xl/sharedStrings.xml");
  const shared = sharedDocument ? all(sharedDocument, "si").map(textOf) : [];

  const rows: ParsedRow[] = [];
  all(sheet, "row").forEach((row, i) => {
    const cells: string[] = [];
    all(row, "c").forEach((c, position) => {
      const ref = c.getAttribute("r");
      const index = ref ? columnIndex(ref) : position;
      if (index > 50) return;
      const type = c.getAttribute("t");
      const value = all(c, "v")[0]?.textContent ?? "";
      if (type === "s") cells[index] = shared[Number(value)] ?? "";
      else if (type === "inlineStr") cells[index] = textOf(c);
      else if (type === "str") cells[index] = value;
      else if (type === "e") cells[index] = "";
      // Plain numbers: "3.00123E9" becomes 3001230000, as Excel shows it.
      else if (value) cells[index] = Number.isFinite(Number(value)) ? String(Number(value) + (dayOffset && Number(value) < 100_000 ? dayOffset : 0)) : value;
    });
    const filled = Array.from(cells, (v) => (v ?? "").trim());
    if (filled.some(Boolean)) rows.push({ number: Number(row.getAttribute("r")) || i + 1, cells: filled });
  });
  return rows;
}
