import { useState } from "react";

import { addDays, dayToDate, formatDay, formatMonth } from "@portal/shared/sales/dates";

import { cn } from "@/lib/utils";

import type { SalesReport } from "../api";

type Trend = SalesReport["trend"];
const SERIES = [
  { key: "generated", label: "Leads", color: "bg-chart-1" },
  { key: "matured", label: "Admitted", color: "bg-chart-2" },
] as const;

/** A round number at or above the highest value, that splits into whole steps. */
function scale(max: number): { top: number; steps: number[] } {
  const size = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000].find((s) => s * 4 >= max) ?? Math.ceil(max / 4);
  const count = Math.max(2, Math.ceil(max / size));
  return { top: size * count, steps: Array.from({ length: count + 1 }, (_, i) => size * i) };
}

const shortDay = (day: string, options: Intl.DateTimeFormatOptions) => dayToDate(day).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
const tick = (unit: Trend["unit"], day: string) => shortDay(day, unit === "month" ? { month: "short" } : { day: "numeric", month: "short" });
const fullName = (unit: Trend["unit"], day: string) =>
  unit === "day" ? formatDay(day) : unit === "week" ? `Week of ${formatDay(day)} – ${formatDay(addDays(day, 6))}` : formatMonth(day);

/** Leads generated and students admitted, side by side per day, week or month. */
export function TrendChart({ trend: { unit, points } }: { trend: Trend }) {
  const [active, setActive] = useState<number | null>(null);
  const { top, steps } = scale(Math.max(0, ...points.map((p) => Math.max(p.generated, p.matured))));
  // Enough labels to read, never so many that they collide on a phone.
  const every = Math.ceil(points.length / 7);
  const shown = active === null ? undefined : points[active];

  return (
    <figure className="m-0">
      <figcaption className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[0.8rem] text-mid-foreground">
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-2">
            <span className={cn("size-[10px] rounded-[3px]", s.color)} aria-hidden /> {s.label}
          </span>
        ))}
      </figcaption>
      <div className="flex" aria-hidden onMouseLeave={() => setActive(null)}>
        <div className="relative mr-2 h-[200px] w-7 shrink-0 text-right text-[0.72rem] text-muted-foreground">
          {steps.map((s) => (
            <span key={s} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: `${(s / top) * 100}%` }}>
              {s}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-[200px]">
            {steps.map((s) => (
              <div key={s} className={cn("absolute inset-x-0 h-px", s === 0 ? "bg-border-strong" : "bg-border")} style={{ bottom: `${(s / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {points.map((p, i) => (
                <div
                  key={p.start}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => setActive(i)}
                  className={cn("flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] px-[1px]", active === i && "bg-muted")}
                >
                  {SERIES.map((s) => (
                    <div
                      key={s.key}
                      className={cn("w-[42%] max-w-[22px] rounded-t-[4px]", s.color)}
                      style={{ height: `${(p[s.key] / top) * 100}%`, minHeight: p[s.key] ? 2 : 0 }}
                    />
                  ))}
                </div>
              ))}
            </div>
            {shown && active !== null ? (
              <div
                className="pointer-events-none absolute top-0 z-10 w-max max-w-[210px] rounded-md border border-border bg-popover px-3 py-2 text-[0.78rem] text-popover-foreground shadow-md"
                style={active < points.length / 2 ? { left: `${((active + 1) / points.length) * 100}%` } : { right: `${(1 - active / points.length) * 100}%` }}
              >
                <p className="mb-1 font-semibold">{fullName(unit, shown.start)}</p>
                {SERIES.map((s) => (
                  <p key={s.key} className="flex items-center gap-2 whitespace-nowrap">
                    <span className={cn("size-[8px] rounded-[2px]", s.color)} /> {s.label}
                    <strong className="ml-auto pl-3">{shown[s.key]}</strong>
                  </p>
                ))}
              </div>
            ) : null}
          </div>
          <div className="mt-2 flex text-[0.72rem] text-muted-foreground">
            {points.map((p, i) => (
              <span key={p.start} className="relative h-4 min-w-0 flex-1">
                {i % every === 0 ? <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{tick(unit, p.start)}</span> : null}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-3 text-[0.8rem]">
        <summary className="w-fit cursor-pointer font-semibold text-primary">Show as table</summary>
        <div className="mt-2 max-h-[240px] overflow-auto rounded-md border border-border">
          <table className="w-full text-left">
            <thead className="bg-muted text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold capitalize">{unit}</th>
                {SERIES.map((s) => (
                  <th key={s.key} className="px-3 py-2 text-right font-semibold">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.start} className="border-t border-border">
                  <td className="px-3 py-1.5">{fullName(unit, p.start)}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{p.generated}</td>
                  <td className="px-3 py-1.5 text-right tabular-nums">{p.matured}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Rows of a name, a bar and a number, scaled to the largest. */
export function BarList({ rows, empty }: { rows: { key: string; label: string; value: number; note?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (rows.every((r) => r.value === 0)) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[112px_minmax(0,1fr)_auto] items-center gap-3 text-[0.84rem]">
          <span className="text-mid-foreground [overflow-wrap:anywhere]">
            {r.label}
            {r.note ? <span className="block text-[0.74rem] text-muted-foreground">{r.note}</span> : null}
          </span>
          <span className="h-[14px]">
            {r.value ? <span className="block h-full min-w-[3px] rounded-r-[4px] bg-chart-1" style={{ width: `${(r.value / max) * 100}%` }} /> : null}
          </span>
          <strong className="min-w-6 text-right font-semibold tabular-nums text-foreground">{r.value}</strong>
        </li>
      ))}
    </ul>
  );
}
