import { useState } from "react";
import { FileSpreadsheet, Upload } from "lucide-react";
import { toast } from "sonner";

import { MAX_IMPORT_ROWS } from "@portal/shared/sales/leads";

import { Alert, ClassicButton, ClassicModal, FormGroup, FormLabel, ModalActions } from "@/components/classic/classic";
import { Select } from "@/components/ui/select";

import { salesAction, useSalesOptions, useSalesUser } from "../api";
import { downloadTemplate, readLeads, type SheetLeads } from "../lib/lead-sheet";

interface Check {
  ready: number;
  problems: { row: number; message: string; duplicate: boolean }[];
}

/** Import leads from Excel: pick a file, see what's wrong row by row, then add the good rows. */
export function ImportModal({ onClose }: { onClose: () => void }) {
  const { programmes, team } = useSalesOptions();
  const user = useSalesUser();
  const [ownerId, setOwnerId] = useState(user.id);
  const [fileName, setFileName] = useState("");
  const [sheet, setSheet] = useState<SheetLeads | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function pick(file: File) {
    setError("");
    setSheet(null);
    setCheck(null);
    setFileName(file.name);
    setBusy(true);
    try {
      const read = await readLeads(file, programmes);
      if (read.rows.length === 0) throw new Error("The file has no leads under its headings.");
      if (read.rows.length > MAX_IMPORT_ROWS) throw new Error(`The file has ${read.rows.length} leads. Import at most ${MAX_IMPORT_ROWS} at a time.`);
      const result = await salesAction<Check>("post", "/leads/import", { rows: read.rows, dryRun: true });
      if (result.status !== "success" || !result.data) throw new Error(result.status === "error" ? result.message : "The file could not be checked.");
      setSheet(read);
      setCheck(result.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file could not be read.");
    }
    setBusy(false);
  }

  async function confirm() {
    if (!sheet) return;
    setBusy(true);
    const result = await salesAction<Check>("post", "/leads/import", { rows: sheet.rows, ownerId });
    setBusy(false);
    if (result.status !== "success") return setError(result.message);
    toast.success(`${result.data!.ready} lead${result.data!.ready === 1 ? "" : "s"} imported.`);
    onClose();
  }

  return (
    <ClassicModal open onClose={onClose} title="Import Leads from Excel" width={600} centered>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-[2px]">
        {error ? <Alert>{error}</Alert> : null}
        <p className="mb-4 text-sm text-mid-foreground">
          Fill in the template, then choose the file here. You'll see any problems before anything is saved.{" "}
          <button type="button" className="font-semibold text-primary underline" onClick={() => void downloadTemplate(programmes)}>
            Download template
          </button>
        </p>
        <input
          id="lead-file"
          type="file"
          accept=".xlsx"
          disabled={busy}
          className="peer sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void pick(file);
            e.target.value = "";
          }}
        />
        <label
          htmlFor="lead-file"
          className="flex min-h-[84px] cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/40 px-4 text-center text-sm text-muted-foreground hover:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring"
        >
          <FileSpreadsheet className="size-5 shrink-0" aria-hidden />
          <span className="[overflow-wrap:anywhere]">{busy && !check ? "Checking…" : fileName || "Choose an Excel file (.xlsx)"}</span>
        </label>

        {check && sheet ? (
          <div className="mt-4">
            <p role="status" className="text-sm font-semibold text-foreground">
              {check.ready} lead{check.ready === 1 ? "" : "s"} ready to import
              {check.problems.length ? `, ${check.problems.length} will be skipped` : ""}.
            </p>
            {check.problems.length ? (
              <ul className="mt-2 max-h-[220px] overflow-y-auto rounded-md border border-border text-[0.82rem]">
                {check.problems.map((p) => (
                  <li key={p.row} className="flex gap-3 border-b border-border px-3 py-2 last:border-0">
                    <span className="w-14 shrink-0 text-muted-foreground">Row {sheet.numbers[p.row]}</span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      {sheet.rows[p.row].studentName ? <strong className="font-semibold">{sheet.rows[p.row].studentName}: </strong> : null}
                      <span className={p.duplicate ? "text-warning" : "text-destructive"}>{p.message}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {user.manages && check.ready ? (
              <FormGroup className="mt-4">
                <FormLabel htmlFor="import-owner">Owner of these leads</FormLabel>
                <Select id="import-owner" value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                  {team
                    .filter((t) => t.assignable)
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id === user.id ? `${t.name} (you)` : t.name}
                      </option>
                    ))}
                </Select>
              </FormGroup>
            ) : null}
          </div>
        ) : null}
      </div>
      <ModalActions className="shrink-0">
        <ClassicButton variant="outline" onClick={onClose}>
          Cancel
        </ClassicButton>
        <ClassicButton disabled={busy || !check?.ready} onClick={() => void confirm()}>
          <Upload className="size-4" /> {check?.ready ? `Import ${check.ready}` : "Import"}
        </ClassicButton>
      </ModalActions>
    </ClassicModal>
  );
}
