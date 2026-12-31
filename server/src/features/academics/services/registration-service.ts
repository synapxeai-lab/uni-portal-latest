import { z } from "zod";

import type { Registration } from "@/generated/prisma/client";
import { badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

import { isValidBatch } from "../lib/batches";
import { receiptKeys } from "../lib/challans";
import { conflictError, notFoundError } from "../lib/http";
import { syncClassroomsFor } from "../lib/offering-classrooms";
import {
  computeRegistrationYear,
  endOfDay,
  openRegistrationWhere,
  SEMESTERS,
  startOfDay,
  type Semester,
} from "../lib/terms";

/** A batch registers under this cap unless an admin overrides it for the period. */
export const DEFAULT_CREDIT_LIMIT = 40;

// Everything here is about the terms every program shares. A program's batch has
// its own registration, changed with the batch (program-batch-service.ts).
const SHARED = { batchId: null };

const label = (semester: string) => semester.charAt(0) + semester.slice(1).toLowerCase();

const date = (message: string) => z.coerce.date({ error: message });
const periodFields = {
  semesterStart: date("A valid semester start date is required"),
  semesterEnd: date("A valid semester end date is required"),
};

export const startRegistrationSchema = z
  .object({
    semester: z.enum(SEMESTERS as [Semester, ...Semester[]], { error: "Semester must be Spring, Summer, or Fall" }),
    startDate: date("A valid start date is required"),
    endDate: date("A valid end date is required"),
    ...periodFields,
  })
  .refine((d) => d.endDate > d.startDate, { message: "End date must be after the start date", path: ["endDate"] })
  .refine((d) => d.semesterEnd > d.semesterStart, {
    message: "Semester end must be after the semester start",
    path: ["semesterEnd"],
  });

export const semesterPeriodSchema = z
  .object(periodFields)
  .refine((d) => d.semesterEnd > d.semesterStart, {
    message: "Semester end must be after the semester start",
    path: ["semesterEnd"],
  });

export const registrationWindowSchema = z
  .object({
    startDate: date("A valid start date is required"),
    endDate: date("A valid end date is required"),
  })
  .refine((d) => d.endDate > d.startDate, { message: "End date must be after the start date", path: ["endDate"] });

export const batchLimitSchema = z.object({
  batch: z.string().min(1, "Batch is required").refine(isValidBatch, { message: "Select a valid batch" }),
  creditLimit: z.number().int().min(1, "Credit limit must be at least 1").max(100, "Credit limit is too high"),
});

type RegistrationRow = { startDate: Date; endDate: Date; closedAt: Date | null };

/** ACTIVE inside [startDate, end of endDate], UPCOMING before, CLOSED after or once ended early. */
export function withRegistrationStatus<T extends RegistrationRow>(registration: T) {
  const now = new Date();
  let status: "UPCOMING" | "ACTIVE" | "CLOSED" = "UPCOMING";
  if (registration.closedAt || now > endOfDay(registration.endDate)) {
    status = "CLOSED";
  } else if (now >= registration.startDate) {
    status = "ACTIVE";
  }
  return { ...registration, status };
}

const include = {
  limits: { orderBy: { batch: "asc" as const } },
  _count: { select: { enrollments: true, challans: true } },
};

export async function listRegistrations() {
  const registrations = await prisma.registration.findMany({
    where: SHARED,
    include,
    orderBy: [{ year: "desc" }, { startDate: "desc" }],
  });
  return registrations.map(withRegistrationStatus);
}

/**
 * For every role's home page: the semester running now (its period covers
 * today, else the latest not yet ended) and the registration window to show
 * (the open one, else the latest).
 */
export async function currentPeriods() {
  const now = new Date();
  const latestFirst = [{ year: "desc" as const }, { startDate: "desc" as const }];
  const [running, unended, open, latest] = await Promise.all([
    prisma.registration.findFirst({
      where: { ...SHARED, semesterStart: { lte: now }, semesterEnd: { gte: startOfDay(now) }, semesterEndedAt: null },
      orderBy: { semesterStart: "desc" },
    }),
    prisma.registration.findFirst({ where: { ...SHARED, semesterEndedAt: null }, orderBy: latestFirst }),
    prisma.registration.findFirst({ where: openRegistrationWhere(now), orderBy: { startDate: "desc" } }),
    prisma.registration.findFirst({ where: SHARED, orderBy: latestFirst }),
  ]);
  const semester = running ?? unended;
  const registration = open ?? latest;
  return {
    semester: semester && {
      semester: semester.semester,
      year: semester.year,
      semesterStart: semester.semesterStart,
      semesterEnd: semester.semesterEnd,
    },
    registration: registration && windowOf(registration),
  };
}

function windowOf(registration: RegistrationRow & { semester: string; year: number }) {
  const { semester, year, startDate, endDate, closedAt, status } = withRegistrationStatus(registration);
  return { semester, year, startDate, endDate, closedAt, status };
}

/** The same for a student of a program's own batch: that batch and its registration. */
export function batchPeriods(registration: Registration) {
  const { semester, year, semesterStart, semesterEnd } = registration;
  return { semester: { semester, year, semesterStart, semesterEnd }, registration: windowOf(registration) };
}

async function assertNoOverlap(semesterStart: Date, semesterEnd: Date, exceptId?: number) {
  const other = await prisma.registration.findFirst({
    where: {
      ...SHARED,
      ...(exceptId ? { id: { not: exceptId } } : {}),
      semesterEndedAt: null,
      semesterStart: { lte: semesterEnd },
      semesterEnd: { gte: semesterStart },
    },
  });
  if (other) {
    throw conflictError(`The semester period overlaps ${label(other.semester)} ${other.year}'s semester period.`);
  }
}

/** Opens registration; the year comes from the semester's window, not the client. */
export async function startRegistration(input: z.infer<typeof startRegistrationSchema>) {
  const year = computeRegistrationYear(input.semester);
  if (await prisma.registration.findUnique({ where: { semester_year: { semester: input.semester, year } } })) {
    throw conflictError(`A registration for ${label(input.semester)} ${year} already exists.`);
  }
  const unended = await prisma.registration.findFirst({
    where: { ...SHARED, semesterEndedAt: null },
    orderBy: [{ year: "desc" }, { startDate: "desc" }],
  });
  if (unended) {
    throw conflictError(
      `The ${label(unended.semester)} ${unended.year} semester has not ended yet. End it before opening registration for the next semester.`,
    );
  }
  await assertNoOverlap(input.semesterStart, input.semesterEnd);
  const registration = await prisma.registration.create({ data: { ...input, year }, include });
  return withRegistrationStatus(registration);
}

async function findRegistration(id: number) {
  const registration = await prisma.registration.findFirst({ where: { ...SHARED, id } });
  if (!registration) {
    throw notFoundError("Registration not found.");
  }
  return registration;
}

/** Ends an active registration early; the original window is kept for the record. */
export async function endRegistration(id: number) {
  const existing = await findRegistration(id);
  if (withRegistrationStatus(existing).status !== "ACTIVE") {
    throw badRequest("Only an active registration can be ended.");
  }
  return withRegistrationStatus(
    await prisma.registration.update({ where: { id }, data: { closedAt: new Date() }, include }),
  );
}

/** Ends the semester (closing its registration too), so the next one can open. */
export async function endSemester(id: number) {
  const existing = await findRegistration(id);
  if (existing.semesterEndedAt) {
    throw badRequest("This semester has already ended.");
  }
  const now = new Date();
  return withRegistrationStatus(
    await prisma.registration.update({
      where: { id },
      data: { semesterEndedAt: now, closedAt: existing.closedAt ?? now },
      include,
    }),
  );
}

/**
 * Deletes a registration with its enrollments (attendance, marks), challans
 * and limits; refused once a challan has a payment. Classroom rosters follow.
 */
export async function deleteRegistration(id: number) {
  const existing = await findRegistration(id);
  const paid = await prisma.challan.count({ where: { registrationId: id, payments: { some: { status: { not: "REJECTED" } } } } });
  if (paid > 0) {
    throw badRequest(
      `${label(existing.semester)} ${existing.year} can't be deleted: ${paid} fee challan${paid === 1 ? " has" : "s have"} a payment.`,
    );
  }
  const pairs = await prisma.enrollment.findMany({
    where: { registrationId: id },
    select: { courseId: true, sectionId: true },
    distinct: ["courseId", "sectionId"],
  });
  const receipts = await receiptKeys({ registrationId: id });
  await prisma.registration.delete({ where: { id } });
  await deleteStoredUploads(receipts);
  await syncClassroomsFor(pairs);
  return existing;
}

export async function setSemesterPeriod(id: number, input: z.infer<typeof semesterPeriodSchema>) {
  await findRegistration(id);
  await assertNoOverlap(input.semesterStart, input.semesterEnd, id);
  return withRegistrationStatus(await prisma.registration.update({ where: { id }, data: input, include }));
}

/**
 * Moves the registration window of a semester that hasn't ended, e.g. to give
 * students more time. Saving clears an early end, so a window that's still
 * running (or starts later) is open again.
 */
export async function setRegistrationWindow(id: number, input: z.infer<typeof registrationWindowSchema>) {
  const existing = await findRegistration(id);
  if (existing.semesterEndedAt) {
    throw badRequest(
      `The ${label(existing.semester)} ${existing.year} semester has ended, so its registration dates can't be changed.`,
    );
  }
  return withRegistrationStatus(
    await prisma.registration.update({ where: { id }, data: { ...input, closedAt: null }, include }),
  );
}

export async function setBatchLimit(id: number, input: z.infer<typeof batchLimitSchema>) {
  await findRegistration(id);
  return prisma.registrationLimit.upsert({
    where: { registrationId_batch: { registrationId: id, batch: input.batch } },
    update: { creditLimit: input.creditLimit },
    create: { registrationId: id, ...input },
  });
}

export async function deleteBatchLimit(id: number, batch: string) {
  await findRegistration(id);
  await prisma.registrationLimit.deleteMany({ where: { registrationId: id, batch } });
}

export { label as semesterLabel };
