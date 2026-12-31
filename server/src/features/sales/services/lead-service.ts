import { z } from "zod";

import type { SessionUser } from "@portal/shared/auth";
import { managesSales } from "@portal/shared/enums";
import { addDays, dateToDay, dayToDate, instituteToday } from "@portal/shared/sales/dates";
import {
  daySchema,
  LEAD_SOURCES,
  LEAD_STAGE_LABELS,
  LEAD_STAGES,
  leadInputSchema,
  type LeadStage,
  type LeadValues,
  LOGGED_ACTIVITIES,
  MANUAL_STAGES,
  MAX_IMPORT_ROWS,
  phoneKey,
} from "@portal/shared/sales/leads";

import { conflictError, notFoundError } from "@/features/academics/lib/http";
import { listCategories } from "@/features/academics/lib/programme-categories";
import type { Prisma } from "@/generated/prisma/client";
import { AdmissionFormStatus, LeadActivityType, UserRole, UserStatus } from "@/generated/prisma/enums";
import { AuthError, badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

import { notifyLead } from "./lead-notifications";

/**
 * Leads: every Sales login and admin sees all of them; only the owner, a
 * Sales Lead or an admin changes one. Each change is written to the lead's history.
 */

export const LEADS_PAGE_SIZE = 50;
const BOARD_COLUMN_SIZE = 50;
const MAX_EXPORT_ROWS = 10_000;
export const OPEN_STAGES: LeadStage[] = ["NEW", "CONTACTED", "VISITED", "FORM_SENT"];

const day = (date: Date | null) => (date ? dateToDay(date) : null);
export const today = () => dayToDate(instituteToday());

export const leadSelect = {
  id: true,
  studentName: true,
  contactName: true,
  contactRelationship: true,
  phone: true,
  email: true,
  programme: true,
  source: true,
  enquiredOn: true,
  notes: true,
  stage: true,
  lostReason: true,
  lostOn: true,
  admittedOn: true,
  nextFollowUpOn: true,
  studentId: true,
  updatedAt: true,
  owner: { select: { id: true, name: true } },
  admissionForm: { select: { status: true, expiresAt: true, submittedAt: true, correctionNote: true } },
} satisfies Prisma.LeadSelect;

export function toLead(row: Prisma.LeadGetPayload<{ select: typeof leadSelect }>) {
  return {
    ...row,
    // Calendar days travel as "YYYY-MM-DD", so no browser shifts them by its time zone.
    enquiredOn: dateToDay(row.enquiredOn),
    lostOn: day(row.lostOn),
    admittedOn: day(row.admittedOn),
    nextFollowUpOn: day(row.nextFollowUpOn),
  };
}

// ---- Access ---------------------------------------------------------------------------

const isManager = (user: SessionUser) => managesSales(user.role);
/** Roles that can own leads. */
export const SALES_ROLES: UserRole[] = [UserRole.SALES, UserRole.SALES_LEAD];
const OWNER_ROLES: UserRole[] = [...SALES_ROLES, UserRole.ADMIN];

/** The lead, when this user may change it. */
export async function loadEditableLead(id: number, user: SessionUser) {
  const lead = await prisma.lead.findUnique({ where: { id }, include: { admissionForm: true } });
  if (!lead) {
    throw notFoundError("Lead not found.");
  }
  if (!isManager(user) && lead.ownerId !== user.id) {
    throw new AuthError("FORBIDDEN", "Only the lead's owner, a Sales Lead or an admin can change it.");
  }
  return lead;
}

async function assertAssignable(ownerId: string) {
  const owner = await prisma.user.findFirst({
    where: { id: ownerId, status: UserStatus.ACTIVE, role: { in: OWNER_ROLES } },
    select: { id: true, name: true },
  });
  if (!owner) {
    throw badRequest("Pick an active member of the sales team.", { ownerId: ["Pick an active member of the sales team."] });
  }
  return owner;
}

async function assertProgrammes(keys: (string | null)[]) {
  if (keys.some(Boolean)) {
    const known = new Set((await listCategories()).map((c) => c.key));
    if (keys.some((key) => key && !known.has(key))) {
      throw badRequest("Pick a valid programme", { programme: ["Pick a valid programme"] });
    }
  }
}

// ---- Reading --------------------------------------------------------------------------

const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());
export const leadFilterSchema = z.object({
  search: optional(z.string().trim().max(100)),
  stage: optional(z.enum(LEAD_STAGES)),
  source: optional(z.enum(LEAD_SOURCES)),
  owner: optional(z.uuid()),
  programme: optional(z.string().max(60)),
  from: optional(daySchema("Invalid start date")),
  to: optional(daySchema("Invalid end date")),
  followUp: optional(z.literal("due")),
  page: optional(z.coerce.number().int().min(1).max(10_000)),
});
export type LeadFilters = z.output<typeof leadFilterSchema>;

function whereFor(filters: LeadFilters): Prisma.LeadWhereInput {
  const { search, from, to } = filters;
  const contains = search ? ({ contains: search, mode: "insensitive" } as const) : undefined;
  // "Ahmed 2" is a name; only something typed as a number is looked up as one.
  const digits = search && !/\p{L}/u.test(search) ? phoneKey(search) : "";
  return {
    ...(filters.source ? { source: filters.source } : {}),
    ...(filters.owner ? { ownerId: filters.owner } : {}),
    ...(filters.programme ? { programme: filters.programme } : {}),
    ...(from || to ? { enquiredOn: { ...(from ? { gte: dayToDate(from) } : {}), ...(to ? { lte: dayToDate(to) } : {}) } } : {}),
    ...(contains
      ? {
          OR: [
            { studentName: contains },
            { contactName: contains },
            { email: contains },
            ...(digits.length >= 3 ? [{ phoneKey: { contains: digits } }] : []),
          ],
        }
      : {}),
    AND: [
      ...(filters.stage ? [{ stage: filters.stage }] : []),
      ...(filters.followUp ? [{ stage: { in: OPEN_STAGES }, nextFollowUpOn: { lte: today() } }] : []),
    ],
  };
}

const newestFirst = [{ enquiredOn: "desc" }, { id: "desc" }] satisfies Prisma.LeadOrderByWithRelationInput[];

/** How many leads each stage holds, ignoring the stage filter itself. */
async function countStages(filters: LeadFilters) {
  const groups = await prisma.lead.groupBy({ by: ["stage"], where: whereFor({ ...filters, stage: undefined }), _count: true });
  return Object.fromEntries(LEAD_STAGES.map((stage) => [stage, groups.find((g) => g.stage === stage)?._count ?? 0])) as Record<LeadStage, number>;
}

export async function listLeads(filters: LeadFilters) {
  const where = whereFor(filters);
  const page = filters.page ?? 1;
  const [rows, total, stages] = await Promise.all([
    prisma.lead.findMany({
      where,
      select: leadSelect,
      orderBy: filters.followUp ? [{ nextFollowUpOn: "asc" }, { id: "asc" }] : newestFirst,
      skip: (page - 1) * LEADS_PAGE_SIZE,
      take: LEADS_PAGE_SIZE,
    }),
    prisma.lead.count({ where }),
    countStages(filters),
  ]);
  return { leads: rows.map(toLead), total, page, pageSize: LEADS_PAGE_SIZE, stages };
}

/** One column per stage, most recently changed first. */
export async function getBoard(filters: LeadFilters) {
  const [stages, ...columns] = await Promise.all([
    countStages(filters),
    ...LEAD_STAGES.map((stage) =>
      prisma.lead.findMany({
        where: whereFor({ ...filters, stage }),
        select: leadSelect,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: BOARD_COLUMN_SIZE,
      }),
    ),
  ]);
  return { stages, columns: LEAD_STAGES.map((stage, i) => ({ stage, leads: columns[i].map(toLead) })) };
}

export async function getLead(id: number) {
  const row = await prisma.lead.findUnique({
    where: { id },
    select: {
      ...leadSelect,
      activities: {
        select: { id: true, type: true, text: true, authorName: true, createdAt: true },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: 200,
      },
    },
  });
  if (!row) {
    throw notFoundError("Lead not found.");
  }
  const { activities, ...lead } = row;
  return { lead: toLead(lead), activities };
}

/** Other leads with the same phone number. */
export async function findByPhone(phone: string, exceptId?: number) {
  const key = phoneKey(phone);
  if (key.length < 7) {
    return [];
  }
  return prisma.lead.findMany({
    where: { phoneKey: key, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true, studentName: true, stage: true, owner: { select: { name: true } } },
    orderBy: { id: "desc" },
    take: 5,
  });
}

/** What the filters and forms offer: programmes and the sales team. */
export async function getOptions() {
  const [categories, team] = await Promise.all([
    listCategories(),
    prisma.user.findMany({
      where: { OR: [{ role: { in: SALES_ROLES } }, { role: UserRole.ADMIN, status: UserStatus.ACTIVE }, { leads: { some: {} } }] },
      select: { id: true, name: true, role: true, status: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    programmes: categories.map((c) => ({ key: c.key, label: c.label })),
    team: team.map((u) => ({
      id: u.id,
      name: u.name,
      role: u.role,
      assignable: u.status === UserStatus.ACTIVE && OWNER_ROLES.includes(u.role),
    })),
  };
}

// ---- Writing --------------------------------------------------------------------------

const followUpDay = daySchema("Pick a valid follow-up date")
  .refine((value) => value >= instituteToday(), { message: "Follow-up date can't be in the past" })
  .refine((value) => value <= addDays(instituteToday(), 730), { message: "Pick a valid follow-up date" })
  .nullish()
  .or(z.literal("").transform(() => null));

export const createLeadSchema = leadInputSchema.extend({
  ownerId: z.uuid("Pick an active member of the sales team.").nullish(),
  nextFollowUpOn: followUpDay,
});
export const updateLeadSchema = leadInputSchema;

const toColumns = ({ enquiredOn, ...values }: LeadValues) => ({
  ...values,
  phoneKey: phoneKey(values.phone),
  enquiredOn: dayToDate(enquiredOn),
});

/** Whoever adds a lead owns it; a Sales Lead or admin can add one for someone else. */
async function ownerFor(ownerId: string | null | undefined, user: SessionUser): Promise<string> {
  if (!ownerId || ownerId === user.id) {
    return user.id;
  }
  if (!isManager(user)) {
    throw new AuthError("FORBIDDEN", "Only a Sales Lead or an admin can add a lead for someone else.");
  }
  return (await assertAssignable(ownerId)).id;
}

export async function createLead({ ownerId, nextFollowUpOn, ...values }: z.output<typeof createLeadSchema>, user: SessionUser) {
  await assertProgrammes([values.programme]);
  const owner = await ownerFor(ownerId, user);
  const lead = await prisma.lead.create({
    data: {
      ...toColumns(values),
      ownerId: owner,
      nextFollowUpOn: nextFollowUpOn ? dayToDate(nextFollowUpOn) : null,
      activities: { create: { type: LeadActivityType.STAGE, toStage: "NEW", text: "Lead added", authorName: user.name ?? "" } },
    },
    select: { id: true, studentName: true },
  });
  if (owner !== user.id) {
    await notifyLead([owner], "New lead assigned to you", `${user.name} assigned you ${lead.studentName}.`, lead.id);
  }
  return lead;
}

export async function updateLead(id: number, values: LeadValues, user: SessionUser) {
  await loadEditableLead(id, user);
  await assertProgrammes([values.programme]);
  await prisma.lead.update({
    where: { id },
    data: {
      ...toColumns(values),
      activities: { create: { type: LeadActivityType.STAGE, text: "Details updated", authorName: user.name ?? "" } },
    },
  });
}

export const stageSchema = z
  .object({
    stage: z.enum(MANUAL_STAGES, { error: "The portal sets this stage itself." }),
    lostReason: z.string().trim().max(200, "Reason is too long").nullish(),
  })
  .refine((value) => value.stage !== "LOST" || value.lostReason, { path: ["lostReason"], message: "Choose why the lead was lost" });

/** Moves a lead by hand. Leaving "Form sent" cancels the parent's link. */
export async function changeStage(id: number, { stage, lostReason }: z.output<typeof stageSchema>, user: SessionUser) {
  const lead = await loadEditableLead(id, user);
  if (lead.stage === "ADMITTED") {
    throw conflictError("This lead is already admitted.");
  }
  if (lead.stage === stage) {
    return;
  }
  if (lead.admissionForm?.status === AdmissionFormStatus.SUBMITTED && stage !== "LOST") {
    throw conflictError("The admission form is waiting for an admin's review.");
  }
  const lost = stage === "LOST";
  await prisma.$transaction(async (tx) => {
    // Only from the stage we just read: an admission approved meanwhile stays.
    const moved = await tx.lead.updateMany({
      where: { id, stage: lead.stage },
      data: {
        stage,
        lostReason: lost ? lostReason : null,
        lostOn: lost ? today() : null,
        ...(lost ? { nextFollowUpOn: null } : {}),
      },
    });
    if (moved.count === 0) {
      throw conflictError("This lead was just changed by someone else. Reload and try again.");
    }
    await tx.admissionForm.updateMany({
      where: { leadId: id, status: { in: [AdmissionFormStatus.OPEN, AdmissionFormStatus.RETURNED, AdmissionFormStatus.SUBMITTED] } },
      data: { status: AdmissionFormStatus.CANCELLED },
    });
    await tx.leadActivity.create({
      data: {
        leadId: id,
        type: LeadActivityType.STAGE,
        fromStage: lead.stage,
        toStage: stage,
        text: `${LEAD_STAGE_LABELS[lead.stage]} → ${LEAD_STAGE_LABELS[stage]}${lost ? `: ${lostReason}` : ""}`,
        authorName: user.name ?? "",
      },
    });
  });
}

export const activitySchema = z.object({
  type: z.enum(LOGGED_ACTIVITIES, { error: "Choose what happened" }),
  text: z.string().trim().min(1, "Write a short note").max(2000, "Notes can be at most 2000 characters"),
  /** Left out: keeps the current follow-up; null clears it. */
  nextFollowUpOn: followUpDay,
});

/** Logs a call, message, visit or note, and optionally when to follow up next. */
export async function addActivity(id: number, { type, text, nextFollowUpOn }: z.output<typeof activitySchema>, user: SessionUser) {
  const lead = await loadEditableLead(id, user);
  if (nextFollowUpOn && !OPEN_STAGES.includes(lead.stage)) {
    throw badRequest("A closed lead has no follow-ups. Reopen it first.");
  }
  await prisma.$transaction([
    prisma.leadActivity.create({ data: { leadId: id, type, text, authorName: user.name ?? "" } }),
    prisma.lead.update({
      where: { id },
      // Touches updatedAt too, so the lead moves up in its board column.
      data: { updatedAt: new Date(), ...(nextFollowUpOn === undefined ? {} : { nextFollowUpOn: nextFollowUpOn ? dayToDate(nextFollowUpOn) : null }) },
    }),
  ]);
}

export const ownerSchema = z.object({ ownerId: z.uuid("Pick an active member of the sales team.") });

/** Sales Leads and admins only (the route checks). */
export async function reassignLead(id: number, ownerId: string, user: SessionUser) {
  const lead = await loadEditableLead(id, user);
  if (lead.ownerId === ownerId) {
    return;
  }
  const owner = await assertAssignable(ownerId);
  await prisma.lead.update({
    where: { id },
    data: { ownerId, activities: { create: { type: LeadActivityType.OWNER, text: `Assigned to ${owner.name}`, authorName: user.name ?? "" } } },
  });
  if (ownerId !== user.id) {
    await notifyLead([ownerId], "Lead assigned to you", `${user.name} assigned you ${lead.studentName}.`, id);
  }
}

/** Admin only (the route checks). Documents not yet moved to a student record go with it. */
export async function deleteLead(id: number) {
  const lead = await prisma.lead.findUnique({
    where: { id },
    select: { admissionForm: { select: { documents: { select: { storageKey: true } } } } },
  });
  if (!lead) {
    throw notFoundError("Lead not found.");
  }
  await prisma.lead.delete({ where: { id } });
  await deleteStoredUploads(lead.admissionForm?.documents.map((d) => d.storageKey) ?? []);
}

// ---- Import and export ----------------------------------------------------------------

export const importSchema = z.object({
  rows: z.array(z.unknown()).min(1, "The file has no leads").max(MAX_IMPORT_ROWS, `Import at most ${MAX_IMPORT_ROWS} leads at a time`),
  ownerId: z.uuid().nullish(),
  /** Only check the rows and report what would happen. */
  dryRun: z.boolean().default(false),
});

/**
 * Checks every row and adds the good ones as new leads. Rows whose number is
 * already a lead, or repeats inside the file, are skipped.
 */
export async function importLeads({ rows, ownerId, dryRun }: z.output<typeof importSchema>, user: SessionUser) {
  const owner = await ownerFor(ownerId, user);
  const programmes = new Set((await listCategories()).map((c) => c.key));
  const parsed = rows.map((row) => leadInputSchema.safeParse(row));
  const keys = parsed.flatMap((p) => (p.success ? [phoneKey(p.data.phone)] : []));
  const taken = new Set((await prisma.lead.findMany({ where: { phoneKey: { in: keys } }, select: { phoneKey: true } })).map((l) => l.phoneKey));

  const problems: { row: number; message: string; duplicate: boolean }[] = [];
  const good: LeadValues[] = [];
  parsed.forEach((p, row) => {
    if (!p.success) {
      problems.push({ row, message: [...new Set(p.error.issues.map((i) => i.message))].join("; "), duplicate: false });
    } else if (p.data.programme && !programmes.has(p.data.programme)) {
      problems.push({ row, message: "Unknown programme", duplicate: false });
    } else if (taken.has(phoneKey(p.data.phone))) {
      problems.push({ row, message: "This phone number is already a lead", duplicate: true });
    } else {
      taken.add(phoneKey(p.data.phone));
      good.push(p.data);
    }
  });

  if (!dryRun && good.length) {
    await prisma.$transaction(async (tx) => {
      const created = await tx.lead.createManyAndReturn({ data: good.map((v) => ({ ...toColumns(v), ownerId: owner })), select: { id: true } });
      await tx.leadActivity.createMany({
        data: created.map(({ id }) => ({ leadId: id, type: LeadActivityType.STAGE, toStage: "NEW" as const, text: "Lead imported", authorName: user.name ?? "" })),
      });
    });
    if (owner !== user.id) {
      await notifyLead([owner], "New leads assigned to you", `${user.name} imported ${good.length} leads for you.`);
    }
  }
  return { ready: good.length, problems };
}

/** The filtered leads for a spreadsheet; members can export only their own. */
export async function exportLeads(filters: LeadFilters, user: SessionUser) {
  const rows = await prisma.lead.findMany({
    where: whereFor(isManager(user) ? filters : { ...filters, owner: user.id }),
    select: leadSelect,
    orderBy: newestFirst,
    take: MAX_EXPORT_ROWS,
  });
  return rows.map(toLead);
}
