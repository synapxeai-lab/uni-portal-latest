import { z } from "zod";

import type { SessionUser } from "@portal/shared/auth";
import { managesSales } from "@portal/shared/enums";
import { addDays, dateToDay, dayToDate, instituteToday, startOfMonth, startOfNextMonth, startOfWeek } from "@portal/shared/sales/dates";
import { daySchema, LEAD_SOURCES, LEAD_STAGES } from "@portal/shared/sales/leads";

import type { Prisma } from "@/generated/prisma/client";
import { AdmissionFormStatus, UserStatus } from "@/generated/prisma/enums";
import { badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";

import { leadSelect, OPEN_STAGES, SALES_ROLES, toLead, today } from "./lead-service";

/**
 * The sales dashboard. In a period, leads are:
 * - generated: enquired in it;
 * - matured: admitted in it (whenever they enquired);
 * - lost: marked lost in it.
 * Conversion looks at the leads generated in the period only: how many of
 * them have been admitted so far. A lead counts for its current owner.
 * Members get their own numbers; Sales Leads and admins the whole team's.
 */

const MAX_DAYS = 731;

export const periodSchema = z
  .object({ from: daySchema("Pick a start date"), to: daySchema("Pick an end date") })
  .refine((p) => p.from <= p.to, { path: ["to"], message: "The end date must be after the start date" })
  .refine((p) => p.to <= addDays(p.from, MAX_DAYS - 1), { path: ["to"], message: "Pick a period of at most two years" });

/** Splits the period into days (up to two weeks), weeks (up to four months) or months. */
export function buckets(from: string, to: string): { unit: "day" | "week" | "month"; starts: string[] } {
  const unit = to <= addDays(from, 13) ? "day" : to <= addDays(from, 122) ? "week" : "month";
  const next = (day: string) => (unit === "day" ? addDays(day, 1) : unit === "week" ? addDays(day, 7) : startOfNextMonth(day));
  const starts: string[] = [];
  for (let day = unit === "day" ? from : unit === "week" ? startOfWeek(from) : startOfMonth(from); day <= to; day = next(day)) {
    starts.push(day);
  }
  return { unit, starts };
}

export async function getReport({ from, to }: z.output<typeof periodSchema>, user: SessionUser) {
  const manager = managesSales(user.role);
  const mine: Prisma.LeadWhereInput = manager ? {} : { ownerId: user.id };
  const range = { gte: dayToDate(from), lte: dayToDate(to) };
  const month = startOfMonth(to);
  const monthRange = { gte: dayToDate(month), lt: dayToDate(startOfNextMonth(month)) };
  const due: Prisma.LeadWhereInput = { ...mine, stage: { in: OPEN_STAGES }, nextFollowUpOn: { lte: today() } };

  const [generated, matured, lost, monthMatured, targets, team, followUps, dueCount, overdueCount, awaitingReview] = await Promise.all([
    prisma.lead.groupBy({ by: ["ownerId", "stage", "source", "enquiredOn"], where: { ...mine, enquiredOn: range }, _count: true }),
    prisma.lead.groupBy({ by: ["ownerId", "admittedOn"], where: { ...mine, admittedOn: range }, _count: true }),
    prisma.lead.groupBy({ by: ["ownerId", "lostReason"], where: { ...mine, lostOn: range }, _count: true }),
    prisma.lead.groupBy({ by: ["ownerId"], where: { ...mine, admittedOn: monthRange }, _count: true }),
    prisma.salesTarget.findMany({ where: { month: dayToDate(month), ...(manager ? {} : { userId: user.id }) } }),
    prisma.user.findMany({
      where: manager ? { OR: [{ role: { in: SALES_ROLES } }, { leads: { some: {} } }] } : { id: user.id },
      select: { id: true, name: true, role: true, status: true },
      orderBy: { name: "asc" },
    }),
    prisma.lead.findMany({ where: due, select: leadSelect, orderBy: [{ nextFollowUpOn: "asc" }, { id: "asc" }], take: 10 }),
    prisma.lead.count({ where: due }),
    prisma.lead.count({ where: { ...due, nextFollowUpOn: { lt: today() } } }),
    prisma.admissionForm.count({ where: { status: AdmissionFormStatus.SUBMITTED, lead: mine } }),
  ]);

  const sum = <T extends { _count: number }>(rows: T[], keep: (row: T) => boolean = () => true) =>
    rows.reduce((total, row) => (keep(row) ? total + row._count : total), 0);

  const { unit, starts } = buckets(from, to);
  const inBucket = (date: Date, i: number) => {
    const value = dateToDay(date);
    return value >= starts[i] && (i === starts.length - 1 || value < starts[i + 1]);
  };

  return {
    from,
    to,
    today: instituteToday(),
    totals: {
      generated: sum(generated),
      matured: sum(matured),
      lost: sum(lost),
      /** Of the leads generated in the period, how many are admitted by now. */
      converted: sum(generated, (g) => g.stage === "ADMITTED"),
    },
    trend: {
      unit,
      points: starts.map((start, i) => ({
        start,
        generated: sum(generated, (g) => inBucket(g.enquiredOn, i)),
        matured: sum(matured, (g) => inBucket(g.admittedOn!, i)),
      })),
    },
    stages: LEAD_STAGES.map((stage) => ({ stage, count: sum(generated, (g) => g.stage === stage) })),
    sources: LEAD_SOURCES.map((source) => ({
      source,
      generated: sum(generated, (g) => g.source === source),
      converted: sum(generated, (g) => g.source === source && g.stage === "ADMITTED"),
    }))
      .filter((s) => s.generated > 0)
      .sort((a, b) => b.generated - a.generated),
    lostReasons: [...new Set(lost.map((l) => l.lostReason ?? "Other"))]
      .map((reason) => ({ reason, count: sum(lost, (l) => (l.lostReason ?? "Other") === reason) }))
      .sort((a, b) => b.count - a.count),
    month,
    team: team
      .map((u) => ({
        id: u.id,
        name: u.name,
        active: u.status === UserStatus.ACTIVE,
        canHaveTarget: SALES_ROLES.includes(u.role),
        generated: sum(generated, (g) => g.ownerId === u.id),
        matured: sum(matured, (g) => g.ownerId === u.id),
        lost: sum(lost, (g) => g.ownerId === u.id),
        converted: sum(generated, (g) => g.ownerId === u.id && g.stage === "ADMITTED"),
        monthMatured: sum(monthMatured, (g) => g.ownerId === u.id),
        target: targets.find((t) => t.userId === u.id)?.target ?? null,
      }))
      // People who left, or admins with a few leads, only when they have numbers to show.
      .filter((u) => (u.active && u.canHaveTarget) || u.generated + u.matured + u.lost + u.monthMatured > 0 || !manager)
      .sort((a, b) => b.matured - a.matured || b.generated - a.generated || a.name.localeCompare(b.name)),
    followUps: { total: dueCount, overdue: overdueCount, leads: followUps.map(toLead) },
    awaitingReview,
  };
}

export const targetsSchema = z.object({
  month: daySchema("Pick a month").refine((day) => day.endsWith("-01"), { message: "Pick a month" }),
  targets: z
    .array(z.object({ userId: z.uuid(), target: z.number().int("Enter whole numbers").min(0, "Enter 0 or more").max(1000, "That target is too high").nullable() }))
    .max(200),
});

/** Sets the month's admissions targets; an empty one removes it. */
export async function saveTargets({ month, targets }: z.output<typeof targetsSchema>) {
  const ids = targets.map((t) => t.userId);
  const known = await prisma.user.count({ where: { id: { in: ids }, role: { in: SALES_ROLES } } });
  if (known !== new Set(ids).size) {
    throw badRequest("Targets can only be set for sales team members.");
  }
  const date = dayToDate(month);
  await prisma.$transaction(
    targets.map(({ userId, target }) =>
      target === null
        ? prisma.salesTarget.deleteMany({ where: { userId, month: date } })
        : prisma.salesTarget.upsert({
            where: { userId_month: { userId, month: date } },
            update: { target },
            create: { userId, month: date, target },
          }),
    ),
  );
}
