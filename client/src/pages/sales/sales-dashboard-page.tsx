import { useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { CalendarCheck, FileCheck2, Target } from "lucide-react";

import { addDays, formatDay, formatMonth, instituteToday, isDay, startOfMonth, startOfNextMonth, startOfWeek } from "@portal/shared/sales/dates";
import { LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS } from "@portal/shared/sales/leads";

import { QueryView } from "@/app/route-states";
import { ClassicButton, FilterPills, TableEmpty } from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { SectionHeader } from "@/components/page/section-header";
import { ListSkeleton } from "@/components/states/skeletons";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import Link from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { queryString } from "@/features/academics/api";
import { type SalesReport, useSalesQuery, useSalesUser } from "@/features/sales/api";
import { FollowUpDay, percent } from "@/features/sales/components/lead-display";
import { TargetsModal } from "@/features/sales/components/targets-modal";
import { BarList, TrendChart } from "@/features/sales/components/trend-chart";
import { cn } from "@/lib/utils";

const PRESETS = { week: "This week", "last-week": "Last week", month: "This month", "last-month": "Last month", year: "This year", custom: "Custom" } as const;
type Preset = keyof typeof PRESETS;

/** Weeks and months are shown whole, so "this week" always runs Monday to Sunday. */
function periodOf(preset: Preset, from: string, to: string): { from: string; to: string } {
  const today = instituteToday();
  const monday = startOfWeek(today);
  const first = startOfMonth(today);
  switch (preset) {
    case "week":
      return { from: monday, to: addDays(monday, 6) };
    case "last-week":
      return { from: addDays(monday, -7), to: addDays(monday, -1) };
    case "last-month":
      return { from: startOfMonth(addDays(first, -1)), to: addDays(first, -1) };
    case "year":
      return { from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
    case "custom":
      return { from, to };
    default:
      return { from: first, to: addDays(startOfNextMonth(first), -1) };
  }
}

function Panel({ title, meta, children, className }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={cn("min-w-0 gap-0 p-5 max-[560px]:p-4", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-heading text-base font-bold text-foreground">{title}</h2>
        {meta ? <span className="text-[0.8rem] text-muted-foreground">{meta}</span> : null}
      </div>
      {children}
    </Card>
  );
}

function Tile({ label, value, note, href }: { label: string; value: ReactNode; note: string; href?: string }) {
  const body = (
    <>
      <p className="text-[0.82rem] font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-[1.9rem] font-bold leading-tight text-foreground">{value}</p>
      <p className="mt-1 text-[0.78rem] text-muted-foreground">{note}</p>
    </>
  );
  const box = "block rounded-xl border border-border bg-card p-4 shadow-xs";
  return href ? (
    <Link href={href} className={cn(box, "transition-colors hover:border-gold")}>
      {body}
    </Link>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** Admissions against the month's target. */
function TargetMeter({ done, target }: { done: number; target: number | null }) {
  if (target === null) return <span className="text-muted-foreground">{done} · no target</span>;
  const share = target ? Math.min(1, done / target) : 1;
  return (
    <div className="min-w-[130px]">
      <span className="text-[0.84rem]">
        <strong>{done}</strong> of {target}
        {done >= target && target > 0 ? <span className="ml-1.5 font-semibold text-success">Reached</span> : null}
      </span>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-chart-1/20">
        <div className="h-full rounded-full bg-chart-1" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

function Dashboard({ report, manages, isAdmin }: { report: SalesReport; manages: boolean; isAdmin: boolean }) {
  const { totals, followUps } = report;
  const [settingTargets, setSettingTargets] = useState(false);
  const range = { from: report.from, to: report.to };
  const leadsHref = (extra: Record<string, string> = {}) => `/sales/leads${queryString({ ...range, ...extra })}`;
  const mine = report.team[0];
  return (
    <>
      <div className="grid grid-cols-4 gap-4 max-[1100px]:grid-cols-2 max-[380px]:grid-cols-1">
        <Tile label="Leads generated" value={totals.generated} note="Enquired in this period" href={leadsHref()} />
        <Tile label="Matured" value={totals.matured} note="Admitted as students in this period" />
        <Tile label="Conversion" value={percent(totals.converted, totals.generated)} note={`${totals.converted} of this period's leads admitted so far`} />
        <Tile label="Lost" value={totals.lost} note="Marked lost in this period" />
      </div>

      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-4 max-[1100px]:grid-cols-1">
        <Panel title="Leads and admissions" meta={`By ${report.trend.unit}`}>
          <TrendChart trend={report.trend} />
        </Panel>
        <Panel
          title="Follow-ups due"
          meta={
            followUps.total > 0 ? (
              <Link href="/sales/leads?followUp=due" className="font-semibold text-primary hover:underline">
                See all {followUps.total}
              </Link>
            ) : null
          }
        >
          {followUps.leads.length === 0 ? (
            <TableEmpty icon={CalendarCheck}>Nothing due today.</TableEmpty>
          ) : (
            <ul className="-my-2">
              {followUps.leads.slice(0, 6).map((l) => (
                <li key={l.id} className="border-b border-border last:border-0">
                  <Link href={`/sales/leads/${l.id}`} className="flex items-center justify-between gap-3 py-2.5 hover:text-primary">
                    <span className="min-w-0">
                      <span className="block truncate text-[0.88rem] font-semibold">{l.studentName}</span>
                      <span className="block truncate text-[0.78rem] text-muted-foreground">
                        {l.phone}
                        {manages && l.owner ? ` · ${l.owner.name}` : ""}
                      </span>
                    </span>
                    <FollowUpDay day={l.nextFollowUpOn} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-3 gap-4 max-[1100px]:grid-cols-1">
        <Panel title="Where they are now" meta="This period's leads">
          <BarList empty="No leads in this period." rows={report.stages.map((s) => ({ key: s.stage, label: LEAD_STAGE_LABELS[s.stage], value: s.count }))} />
        </Panel>
        <Panel title="Where they came from" meta="This period's leads">
          <BarList
            empty="No leads in this period."
            rows={report.sources.map((s) => ({ key: s.source, label: LEAD_SOURCE_LABELS[s.source], value: s.generated, note: s.converted ? `${s.converted} admitted` : undefined }))}
          />
        </Panel>
        <Panel title="Why leads were lost">
          <BarList empty="No leads lost in this period." rows={report.lostReasons.map((r) => ({ key: r.reason, label: r.reason, value: r.count }))} />
        </Panel>
      </div>

      {manages ? (
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-heading text-base font-bold text-foreground">Team</h2>
            <ClassicButton variant="outline" onClick={() => setSettingTargets(true)}>
              <Target className="size-4" /> Set targets
            </ClassicButton>
          </div>
          {report.team.length === 0 ? (
            <Card className="p-0">
              <TableEmpty icon={Target}>No sales team yet. {isAdmin ? "Add Sales Members on the Users page." : "An admin adds them on the Users page."}</TableEmpty>
            </Card>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="text-right">Leads</TableHead>
                  <TableHead className="text-right">Matured</TableHead>
                  <TableHead className="text-right">Conversion</TableHead>
                  <TableHead className="text-right">Lost</TableHead>
                  <TableHead>{formatMonth(report.month)} target</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.team.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>
                      <Link href={leadsHref({ owner: t.id })} className="font-semibold hover:text-primary hover:underline">
                        {t.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{t.generated}</TableCell>
                    <TableCell className="text-right tabular-nums">{t.matured}</TableCell>
                    <TableCell className="text-right tabular-nums">{percent(t.converted, t.generated)}</TableCell>
                    <TableCell className="text-right tabular-nums">{t.lost}</TableCell>
                    <TableCell>{t.canHaveTarget ? <TargetMeter done={t.monthMatured} target={t.target} /> : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      ) : mine ? (
        <Panel title="My target" meta={formatMonth(report.month)}>
          <TargetMeter done={mine.monthMatured} target={mine.target} />
        </Panel>
      ) : null}
      {settingTargets ? <TargetsModal month={report.month} team={report.team} onClose={() => setSettingTargets(false)} /> : null}
    </>
  );
}

/** Sales numbers for a week, month or any period: the whole team's for Sales Leads and admins, their own for members. */
export default function SalesDashboardPage() {
  const { isAdmin, manages } = useSalesUser();
  const [params, setParams] = useSearchParams();
  const chosen = params.get("period") ?? "month";
  const preset: Preset = chosen in PRESETS ? (chosen as Preset) : "month";
  const month = periodOf("month", "", "");
  const period = periodOf(preset, params.get("from") ?? month.from, params.get("to") ?? month.to);
  const valid = isDay(period.from) && isDay(period.to) && period.from <= period.to && period.to < addDays(isDay(period.from) ? period.from : month.from, 731);
  const query = useSalesQuery<SalesReport>(valid ? `/report${queryString(period)}` : null, { keepPrevious: true });
  const setDate = (name: "from" | "to", value: string) => setParams({ period: "custom", ...period, [name]: value }, { replace: true });

  return (
    <PageContainer className="gap-4">
      <SectionHeader
        title="Sales Dashboard"
        description={`${manages ? "The whole team" : "Your own leads"} · ${valid ? `${formatDay(period.from)} – ${formatDay(period.to)}` : "pick a period"}`}
        back={false}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <FilterPills
          label="Period"
          value={preset}
          onChange={(p) => setParams(p === "custom" ? { period: p, ...period } : p === "month" ? {} : { period: p }, { replace: true })}
          options={(Object.keys(PRESETS) as Preset[]).map((p) => ({ value: p, label: PRESETS[p] }))}
        />
        {preset === "custom" ? (
          <div className="flex flex-wrap items-center gap-2 text-[0.8rem] text-muted-foreground">
            <Input aria-label="From" type="date" value={period.from} onChange={(e) => setDate("from", e.target.value)} className="h-[38px] w-[150px] px-2 text-sm" />
            to
            <Input aria-label="To" type="date" value={period.to} onChange={(e) => setDate("to", e.target.value)} className="h-[38px] w-[150px] px-2 text-sm" />
          </div>
        ) : null}
      </div>
      {isAdmin && query.data?.awaitingReview ? (
        <Link
          href="/sales/admissions"
          className="flex items-center gap-3 rounded-xl border border-warning-border bg-warning-soft px-4 py-3 text-sm font-semibold text-warning hover:underline"
        >
          <FileCheck2 className="size-5 shrink-0" aria-hidden />
          {query.data.awaitingReview} admission form{query.data.awaitingReview === 1 ? " is" : "s are"} waiting for your review
        </Link>
      ) : null}
      {valid ? (
        <QueryView query={query} loading={<ListSkeleton rows={6} />}>
          {(report) => (
            <div className={cn("flex flex-col gap-4", query.isPlaceholderData && "opacity-60 transition-opacity")}>
              <Dashboard report={report} manages={manages} isAdmin={isAdmin} />
            </div>
          )}
        </QueryView>
      ) : (
        <p role="alert" className="text-sm text-destructive">
          Pick a start date before the end date, at most two years apart.
        </p>
      )}
    </PageContainer>
  );
}
