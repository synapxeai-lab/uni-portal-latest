import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ChevronLeft, ChevronRight, Contact, Download, Plus, Upload } from "lucide-react";
import { toast } from "sonner";

import { formatDay } from "@portal/shared/sales/dates";
import { LEAD_SOURCE_LABELS, LEAD_SOURCES, LEAD_STAGE_LABELS, LEAD_STAGES } from "@portal/shared/sales/leads";

import { QueryView } from "@/app/route-states";
import { ClassicButton, FilterPills, SearchBox, TableEmpty, useViewMode, ViewToggle } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { ListSkeleton } from "@/components/states/skeletons";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { queryString } from "@/features/academics/api";
import { TableCard } from "@/features/academics/components/ui";
import { type LeadBoard, type LeadList, useSalesOptions, useSalesQuery, useSalesUser } from "@/features/sales/api";
import { ImportModal } from "@/features/sales/components/import-modal";
import { FollowUpDay, shortProgramme, StagePill } from "@/features/sales/components/lead-display";
import { LeadModal } from "@/features/sales/components/lead-modal";
import { LeadsBoard } from "@/features/sales/components/leads-board";
import { exportLeads } from "@/features/sales/lib/lead-sheet";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useRouter } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const FILTERS = ["stage", "source", "owner", "programme", "from", "to", "followUp"] as const;
type Filter = (typeof FILTERS)[number] | "search" | "page";

const muted = "text-[0.8rem] text-muted-foreground";

/** Every lead, as a list or a board by stage. Filters live in the address, so the dashboard can link to a filtered list. */
export default function LeadsPage() {
  const router = useRouter();
  const user = useSalesUser();
  const { programmes, team } = useSalesOptions();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useViewMode("leads", "list");
  const board = view === "cards";
  const [search, setSearch] = useState(params.get("search") ?? "");
  const debounced = useDebouncedValue(search.trim(), 300);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const value = (name: Filter) => params.get(name) ?? "";
  const set = (changes: Partial<Record<Filter, string>>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        // Any new filter starts from the first page.
        for (const [name, v] of Object.entries({ page: "", ...changes })) {
          if (v) next.set(name, v);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );
  useEffect(() => {
    if (debounced !== (params.get("search") ?? "")) set({ search: debounced });
    // Only when the typed text settles; other filters set the address themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const filters = Object.fromEntries([...FILTERS, "search" as const].map((name) => [name, value(name)]));
  // The board shows every stage side by side, so the stage filter is the list's only.
  const boardFilters = { ...filters, stage: "" };
  const listQuery = useSalesQuery<LeadList>(board ? null : `/leads${queryString({ ...filters, page: value("page") })}`, { keepPrevious: true });
  const boardQuery = useSalesQuery<LeadBoard>(board ? `/leads/board${queryString(boardFilters)}` : null, { keepPrevious: true });
  const stages = (board ? boardQuery : listQuery).data?.stages;
  const all = stages ? LEAD_STAGES.reduce((n, stage) => n + stages[stage], 0) : undefined;
  const filtered = Object.values(board ? boardFilters : filters).some(Boolean);

  const programmeLabel = (key: string | null) => {
    const label = programmes.find((p) => p.key === key)?.label;
    return label ? shortProgramme(label) : (key ?? "—");
  };

  async function download() {
    setExporting(true);
    try {
      const count = await exportLeads(queryString(board ? boardFilters : filters), programmes);
      toast.success(`${count} lead${count === 1 ? "" : "s"} exported.`);
    } catch {
      toast.error("Couldn't export the leads. Please try again.");
    }
    setExporting(false);
  }

  const select = (name: Filter, label: string, options: [string, string][]) => (
    <Select aria-label={label} value={value(name)} onChange={(e) => set({ [name]: e.target.value })} className="h-[38px] w-auto min-w-[130px] max-w-[230px] text-sm max-[560px]:max-w-none max-[560px]:flex-1">
      <option value="">{label}: All</option>
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </Select>
  );
  const date = (name: "from" | "to", label: string) => (
    <label className="flex items-center gap-2 text-[0.8rem] text-muted-foreground max-[560px]:flex-1">
      {label}
      <Input type="date" value={value(name)} onChange={(e) => set({ [name]: e.target.value })} className="h-[38px] w-[150px] px-2 text-sm max-[560px]:w-full" />
    </label>
  );

  return (
    <PageContainer className="gap-4">
      <SectionHeader
        title="Sales Leads"
        description={all === undefined ? "Students and parents who asked about joining" : `${all} lead${all === 1 ? "" : "s"}${filtered ? (all === 1 ? " matches your filters" : " match your filters") : ""}`}
        breadcrumbs={[{ label: "Sales Leads" }]}
        breadcrumbsHomeHref="/sales"
        actions={
          <div className="flex flex-wrap gap-2">
            <ClassicButton variant="outline" onClick={() => setImporting(true)}>
              <Upload className="size-4" /> Import
            </ClassicButton>
            <ClassicButton
              variant="outline"
              onClick={() => void download()}
              disabled={exporting}
              title={user.manages ? "Export the leads shown" : "Export your own leads, with the filters shown"}
            >
              <Download className="size-4" /> Export
            </ClassicButton>
            <ClassicButton onClick={() => setAdding(true)}>
              <Plus className="size-4" /> Add Lead
            </ClassicButton>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={search} onChange={setSearch} placeholder="Search by name, phone, or email…" />
        <ViewToggle view={view} onChange={setView} labels={{ cards: "Board", list: "List" }} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {select("owner", "Owner", team.map((t) => [t.id, t.id === user.id ? `${t.name} (me)` : t.name]))}
        {select("source", "Source", LEAD_SOURCES.map((s) => [s, LEAD_SOURCE_LABELS[s]]))}
        {select("programme", "Programme", programmes.map((p) => [p.key, shortProgramme(p.label)]))}
        {select("followUp", "Follow-up", [["due", "Due or overdue"]])}
        {date("from", "From")}
        {date("to", "To")}
        {filtered ? (
          <button
            type="button"
            className="rounded-md px-2 py-1 text-[0.8rem] font-semibold text-primary hover:underline"
            onClick={() => {
              setSearch("");
              setParams({}, { replace: true });
            }}
          >
            Clear filters
          </button>
        ) : null}
      </div>
      {!board ? (
        <FilterPills
          label="Stage"
          value={value("stage")}
          onChange={(stage) => set({ stage })}
          options={[{ value: "", label: "All", count: all }, ...LEAD_STAGES.map((s) => ({ value: s, label: LEAD_STAGE_LABELS[s], count: stages?.[s] }))]}
        />
      ) : null}

      {board ? (
        <QueryView query={boardQuery} loading={<ListSkeleton rows={6} />}>
          {(data) => <LeadsBoard board={data} />}
        </QueryView>
      ) : (
        <QueryView query={listQuery} loading={<ListSkeleton rows={8} />}>
          {({ leads, total, page, pageSize }) => (
            <>
              <TableCard className={cn(listQuery.isPlaceholderData && "opacity-60 transition-opacity")}>
                {leads.length === 0 ? (
                  <TableEmpty icon={Contact}>{filtered ? "No leads match your filters." : "No leads yet. Add the first one, or import a spreadsheet."}</TableEmpty>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Student</TableHead>
                        <TableHead>Contact</TableHead>
                        <TableHead>Programme</TableHead>
                        <TableHead>Source</TableHead>
                        <TableHead>Stage</TableHead>
                        <TableHead>Follow-up</TableHead>
                        <TableHead>Owner</TableHead>
                        <TableHead>Enquired</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {leads.map((l) => (
                        <TableRow key={l.id} className="cursor-pointer" onClick={() => router.push(`/sales/leads/${l.id}`)}>
                          <TableCell>
                            <Link
                              href={`/sales/leads/${l.id}`}
                              onClick={(e) => e.stopPropagation()}
                              className="block min-w-[130px] whitespace-normal font-semibold text-foreground hover:text-primary hover:underline"
                            >
                              {l.studentName}
                            </Link>
                          </TableCell>
                          <TableCell>
                            <div>{l.phone}</div>
                            {l.contactName ? (
                              <div className={muted}>
                                {l.contactName}
                                {l.contactRelationship ? ` (${l.contactRelationship})` : ""}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="min-w-[150px] !whitespace-normal">{programmeLabel(l.programme)}</TableCell>
                          <TableCell>{LEAD_SOURCE_LABELS[l.source]}</TableCell>
                          <TableCell>
                            <StagePill stage={l.stage} />
                          </TableCell>
                          <TableCell>{l.nextFollowUpOn ? <FollowUpDay day={l.nextFollowUpOn} /> : <span className={muted}>—</span>}</TableCell>
                          <TableCell>{l.owner?.name ?? "—"}</TableCell>
                          <TableCell className={muted}>{formatDay(l.enquiredOn)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TableCard>
              {total > pageSize ? (
                <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                  <span>
                    {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
                  </span>
                  <div className="flex gap-2">
                    <ClassicButton variant="outline" size="sm" disabled={page <= 1} onClick={() => set({ page: page > 2 ? String(page - 1) : "" })}>
                      <ChevronLeft className="size-4" /> Previous
                    </ClassicButton>
                    <ClassicButton variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => set({ page: String(page + 1) })}>
                      Next <ChevronRight className="size-4" />
                    </ClassicButton>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </QueryView>
      )}

      {adding ? <LeadModal onClose={() => setAdding(false)} /> : null}
      {importing ? <ImportModal onClose={() => setImporting(false)} /> : null}
    </PageContainer>
  );
}
