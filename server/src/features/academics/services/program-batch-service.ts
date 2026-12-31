import { z } from "zod";

import { batchPrefix, defaultRegisterBy, endOfDuration } from "@portal/shared/academics/programs";
import { dateToDay, dayToDate, isDay } from "@portal/shared/sales/dates";

import type { Prisma } from "@/generated/prisma/client";
import { badRequest } from "@/http/errors";
import { prisma } from "@/lib/prisma";

import { findProgramBatch } from "../lib/batches";
import { conflictError, notFoundError } from "../lib/http";
import { archiveOfferingsWhere } from "../lib/offering-classrooms";
import { timeframeFields } from "../lib/timeframe";
import { offerDiplomaToBatch } from "./offering-service";

/**
 * A batch of one program: a single run of it with its own dates, e.g.
 * 2027-ABS-01. A program has as many as it is offered, at any time of the
 * year, and they can overlap. The program's timeframe sets when a batch ends;
 * the dates can be changed later if it starts late or runs over. Its students
 * register themselves for its courses, from when it is added until the
 * `registerBy` day (its Registration). Sections refer to a batch by its name.
 */

const dayField = (required: string) =>
  z
    .string({ error: required })
    .refine(isDay, { message: required, abort: true })
    .refine((day) => day >= "2000-01-01" && day <= "2100-12-31", { message: "Enter a valid year" });

const REGISTER_BY_ERROR = { message: "Registration must close before the batch ends", path: ["registerBy"] };

export const createProgramBatchSchema = z.object({
  departmentId: z.number({ error: "Program is required" }).int(),
  startsOn: dayField("Start date is required"),
  registerBy: dayField("Last day to register is required").optional(),
  // Only for a program that has no timeframe yet; saved on it.
  durationCount: timeframeFields.durationCount.nullish(),
  durationUnit: timeframeFields.durationUnit.or(z.literal("")).nullish(),
});
export const updateProgramBatchSchema = z
  .object({
    startsOn: dayField("Start date is required"),
    endsOn: dayField("End date is required"),
    registerBy: dayField("Last day to register is required").optional(),
  })
  .refine((dates) => dates.endsOn > dates.startsOn, { message: "End date must be after the start date", path: ["endsOn"] })
  .refine((dates) => !dates.registerBy || dates.registerBy <= dates.endsOn, REGISTER_BY_ERROR);

type Dates = Required<z.infer<typeof updateProgramBatchSchema>>;
const dateColumns = ({ startsOn, endsOn }: Pick<Dates, "startsOn" | "endsOn">) => ({ startsOn: dayToDate(startsOn), endsOn: dayToDate(endsOn) });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** Saves a program's next batch with Section A, and returns its name. The number goes up by one and is never reused. */
async function addBatch(tx: Prisma.TransactionClient, program: { id: number; code: string }, dates: Dates) {
  const prefix = batchPrefix(dates.startsOn, program.code);
  let name: string;
  do {
    const { last } = await tx.batchCounter.upsert({
      where: { prefix },
      create: { prefix, last: 1 },
      update: { last: { increment: 1 } },
    });
    name = `${prefix}-${String(last).padStart(2, "0")}`;
    // A shared batch may have been given this name by hand.
  } while (await tx.batch.count({ where: { name: { equals: name, mode: "insensitive" } } }));
  const year = Number(dates.startsOn.slice(0, 4));
  const { startsOn, endsOn } = dateColumns(dates);
  await tx.batch.create({
    data: {
      name,
      year,
      departmentId: program.id,
      startsOn,
      endsOn,
      registration: {
        create: { semester: name, year, startDate: new Date(), endDate: dayToDate(dates.registerBy), semesterStart: startsOn, semesterEnd: endsOn },
      },
    },
  });
  await tx.section.create({ data: { departmentId: program.id, batch: name, label: "A" } });
  return name;
}

/** Offers a program: a new batch with Section A and all the program's courses, ending when the program's timeframe is up. */
export async function createProgramBatch({ departmentId, startsOn, ...input }: z.infer<typeof createProgramBatchSchema>, actorId: string) {
  const program = await prisma.department.findUnique({
    where: { id: departmentId },
    select: { id: true, code: true, durationCount: true, durationUnit: true, _count: { select: { courses: true } } },
  });
  if (!program) {
    throw notFoundError("Program not found.");
  }
  const hasTimeframe = Boolean(program.durationCount && program.durationUnit);
  const durationCount = hasTimeframe ? program.durationCount : input.durationCount;
  const durationUnit = hasTimeframe ? program.durationUnit : input.durationUnit;
  if (!durationCount || !durationUnit) {
    throw badRequest("Set how long the program takes first.", {
      ...(durationCount ? {} : { durationCount: ["Timeframe is required"] }),
      ...(durationUnit ? {} : { durationUnit: ["Choose weeks or months"] }),
    });
  }
  const endsOn = endOfDuration(startsOn, durationCount, durationUnit);
  const dates = { startsOn, endsOn, registerBy: input.registerBy ?? defaultRegisterBy(startsOn, endsOn) };
  if (dates.registerBy > endsOn) {
    throw badRequest(REGISTER_BY_ERROR.message, { registerBy: [REGISTER_BY_ERROR.message] });
  }
  const name = await prisma.$transaction(async (tx) => {
    if (!hasTimeframe) {
      await tx.department.update({ where: { id: departmentId }, data: { durationCount, durationUnit } });
    }
    return addBatch(tx, program, dates);
  });
  await offerDiplomaToBatch(departmentId, name, actorId);
  return {
    batch: { name, departmentId, ...dates },
    message: `Batch ${name} added with Section A and ${plural(program._count.courses, "course")}.`,
  };
}

async function requireProgramBatch(name: string) {
  const batch = await findProgramBatch(name);
  if (!batch) {
    throw notFoundError("Batch not found.");
  }
  return batch;
}

/** Changes a batch's dates. Its name stays, even if it now starts in another year. */
export async function updateProgramBatch(name: string, dates: z.infer<typeof updateProgramBatchSchema>) {
  const batch = await requireProgramBatch(name);
  const { startsOn, endsOn } = dateColumns(dates);
  // Left out, it stays, unless the batch now ends before it.
  const registerBy = [dates.registerBy ?? dateToDay(batch.registration!.endDate), dates.endsOn].sort()[0];
  await prisma.batch.update({
    where: { id: batch.id },
    data: {
      startsOn,
      endsOn,
      registration: {
        update: { semesterStart: startsOn, semesterEnd: endsOn, endDate: dayToDate(registerBy) },
      },
    },
  });
  return { batch: { name, departmentId: batch.departmentId, ...dates, registerBy }, message: `Batch ${name} updated.` };
}

/** Deletes a batch with its sections; refused while it has students. */
export async function deleteProgramBatch(name: string) {
  const batch = await requireProgramBatch(name);
  const students = await prisma.student.count({
    where: { OR: [{ batch: name }, { enrolledSections: { some: { batch: name } } }, { enrollments: { some: { section: { batch: name } } } }] },
  });
  if (students > 0) {
    throw conflictError(`Batch ${name} still has ${plural(students, "student")}. Move or remove them before deleting the batch.`);
  }
  await archiveOfferingsWhere({ section: { batch: name } });
  await prisma.$transaction([
    prisma.section.deleteMany({ where: { batch: name } }),
    prisma.batch.delete({ where: { id: batch.id } }),
  ]);
  return { message: `Batch ${name} deleted.` };
}

/** Every program's batches with their sections, courses and students, latest start first. */
export async function listProgramBatches() {
  const batches = await prisma.batch.findMany({
    where: { departmentId: { not: null } },
    select: {
      name: true,
      startsOn: true,
      endsOn: true,
      registration: { select: { endDate: true } },
      department: { select: { id: true, code: true, name: true, category: true, color: true, bg: true } },
    },
    orderBy: [{ startsOn: "desc" }, { name: "desc" }],
  });
  const sections = await prisma.section.findMany({
    where: { batch: { in: batches.map((b) => b.name) } },
    select: { batch: true, courseLinks: { select: { courseId: true } }, _count: { select: { students: true } } },
  });
  const byBatch = new Map<string, typeof sections>();
  for (const section of sections) {
    byBatch.set(section.batch, [...(byBatch.get(section.batch) ?? []), section]);
  }
  return batches.map(({ registration, ...batch }) => {
    const own = byBatch.get(batch.name) ?? [];
    return {
      ...batch,
      startsOn: dateToDay(batch.startsOn!),
      endsOn: dateToDay(batch.endsOn!),
      registerBy: dateToDay(registration!.endDate),
      sections: own.length,
      courses: new Set(own.flatMap((s) => s.courseLinks.map((link) => link.courseId))).size,
      students: own.reduce((sum, s) => sum + s._count.students, 0),
    };
  });
}
