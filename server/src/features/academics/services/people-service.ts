import { z } from "zod";

import { comparePeriods } from "@portal/shared/academics/terms";

import { dateToDay, instituteToday } from "@portal/shared/sales/dates";

import type { Prisma } from "@/generated/prisma/client";
import { UserRole } from "@/generated/prisma/enums";
import { badRequest } from "@/http/errors";
import { invalidateClassroom, invalidateUser } from "@/lib/cache/tags";
import { DELETE_ACCOUNT_TX, deleteAccountTx } from "@/lib/delete-account";
import { prisma } from "@/lib/prisma";
import { deleteStoredUploads } from "@/lib/storage/stored-uploads";

import { findProgramBatch, getBatchYears, isValidBatch } from "../lib/batches";
import { receiptKeys } from "../lib/challans";
import { conflictError, notFoundError } from "../lib/http";
import { categoryKeyField } from "../lib/programme-categories";
import { syncEnrolledSection } from "../lib/section-sync";
import { syncClassroomsFor } from "../lib/offering-classrooms";
import { amountField, payError, TEACHER_TYPES } from "../lib/teacher-pay";
import { computeStudentSemester, withCurrentDiplomas } from "../lib/terms";
import { ensureLoginFor, syncLogin } from "../lib/user-accounts";
import {
  assertCnicImages,
  type DocumentChanges,
  documentSelect,
  documentsToDrop,
  withStoredDocuments,
} from "./student-document-service";

const cnic = (label: string) =>
  z.string().trim().regex(/^\d{5}-\d{7}-\d$/, `${label} must be in format 12345-1234567-1`);
const required = (message: string) => z.string().trim().min(1, message);

// ---- Teachers -------------------------------------------------------------------------

const teacherFields = {
  name: z.string().trim().min(2, "Teacher name must be at least 2 characters"),
  phone: required("Phone number is required"),
  email: z.string().trim().email("Invalid email address"),
  address: required("Address is required"),
  cnic: cnic("CNIC"),
  qualification: required("Qualification is required"),
  programme: categoryKeyField(),
  type: z.enum(TEACHER_TYPES, { error: "Teacher type is required" }).optional(),
  salary: amountField("Salary").nullable().optional(),
  ratePerCreditHour: amountField("Rate per credit hour").nullable().optional(),
  guardianName: required("Guardian name is required"),
  guardianContact: required("Guardian contact is required"),
  guardianCnic: cnic("Guardian CNIC"),
};
export const createTeacherSchema = z.object(teacherFields);
export const updateTeacherSchema = z.object(teacherFields).partial();

const teacherInclude = {
  sectionCourses: {
    include: {
      course: { select: { id: true, code: true, name: true, creditHours: true } },
      section: {
        select: { id: true, label: true, batch: true, department: { select: { id: true, code: true, name: true, color: true, bg: true } } },
      },
    },
  },
  user: { select: { id: true, status: true } },
} satisfies Prisma.TeacherInclude;

export function listTeachers(search?: string) {
  return prisma.teacher.findMany({
    where: search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {},
    include: teacherInclude,
    orderBy: { name: "asc" },
  });
}

export async function getTeacher(id: number) {
  const teacher = await prisma.teacher.findUnique({ where: { id }, include: teacherInclude });
  if (!teacher) {
    throw notFoundError("Teacher not found.");
  }
  return teacher;
}

async function assertTeacherUnique(email?: string, cnicValue?: string, exceptId?: number) {
  if (!email && !cnicValue) {
    return;
  }
  const clash = await prisma.teacher.findFirst({
    where: {
      ...(exceptId ? { id: { not: exceptId } } : {}),
      OR: [...(email ? [{ email }] : []), ...(cnicValue ? [{ cnic: cnicValue }] : [])],
    },
  });
  if (clash) {
    throw conflictError("A teacher with this email or CNIC already exists.");
  }
}

export async function createTeacher(input: z.infer<typeof createTeacherSchema>) {
  const invalidPay = payError({ type: "PERMANENT", ...input });
  if (invalidPay) {
    throw badRequest(invalidPay);
  }
  await assertTeacherUnique(input.email, input.cnic);
  const { userId, login } = await ensureLoginFor(input, UserRole.TEACHER);
  const teacher = await prisma.teacher.create({ data: { ...input, userId }, include: teacherInclude });
  return { teacher, login };
}

export async function updateTeacher(id: number, input: z.infer<typeof updateTeacherSchema>) {
  const target = await prisma.teacher.findUnique({ where: { id } });
  if (!target) {
    throw notFoundError("Teacher not found.");
  }
  const invalidPay = payError({ ...target, ...input });
  if (invalidPay) {
    throw badRequest(invalidPay);
  }
  await assertTeacherUnique(
    input.email !== target.email ? input.email : undefined,
    input.cnic !== target.cnic ? input.cnic : undefined,
    id,
  );
  const teacher = await prisma.teacher.update({ where: { id }, data: input, include: teacherInclude });
  await syncLogin(teacher.userId, teacher);
  return teacher;
}

/**
 * Deleting a record deletes its login too (lib/delete-account.ts), in one
 * transaction. The admin doing it (`heirId`) takes over the course classrooms
 * the login owned and the teaching material in them.
 */
async function deleteRecordAndLogin(
  userId: string | null,
  heirId: string,
  deleteRecord: (tx: Prisma.TransactionClient) => Promise<unknown>,
) {
  const classroomIds = await prisma.$transaction(async (tx) => {
    await deleteRecord(tx);
    return userId ? deleteAccountTx(tx, userId, heirId) : [];
  }, DELETE_ACCOUNT_TX);
  if (userId) {
    invalidateUser(userId);
  }
  if (classroomIds.length) {
    invalidateClassroom(...classroomIds);
  }
}

export async function deleteTeacher(id: number, heirId: string) {
  const target = await prisma.teacher.findUnique({ where: { id } });
  if (!target) {
    throw notFoundError("Teacher not found.");
  }
  await deleteRecordAndLogin(target.userId, heirId, (tx) => tx.teacher.delete({ where: { id } }));
}

// ---- Students -------------------------------------------------------------------------

// "YYYY-MM-DD" from a date input, stored as midnight UTC.
const dob = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth is required")
  .transform((value) => new Date(`${value}T00:00:00Z`))
  .refine((date) => !Number.isNaN(date.getTime()) && date < new Date(), {
    message: "Enter a valid date of birth",
  });

const studentFields = {
  name: z.string().trim().min(2, "Student name must be at least 2 characters"),
  rollNo: required("Roll number is required"),
  email: z.string().trim().email("Invalid email address"),
  phone: required("Phone number is required"),
  address: required("Address is required"),
  cnic: cnic("CNIC"),
  dob,
  gender: z.enum(["MALE", "FEMALE", "OTHER"], { error: "Gender is required" }),
  lastQualification: required("Last qualification is required"),
  passingYear: z.coerce
    .number({ error: "Passing year is required" })
    .int()
    .min(1950, "Enter a valid passing year")
    .max(new Date().getFullYear() + 1, "Enter a valid passing year"),
  grade: required("Grade is required"),
  university: required("Board / university is required"),
  programme: categoryKeyField(),
  batch: required("Batch is required").refine(async (batch) => (await isValidBatch(batch)) || Boolean(await findProgramBatch(batch)), { message: "Select a valid batch" }),
  section: required("Section is required"),
  guardianName: required("Guardian name is required"),
  guardianContact: required("Guardian contact is required"),
  guardianCnic: cnic("Guardian CNIC"),
  guardianRelationship: required("Guardian relationship is required"),
  guardianEmail: z.string().trim().email("Invalid guardian email address"),
};
export const createStudentSchema = z.object(studentFields);
export const updateStudentSchema = z.object(studentFields).partial();

export async function listStudents(params: { search?: string; programme?: string; batch?: string }) {
  const students = await prisma.student.findMany({
    where: {
      ...(params.programme ? { programme: params.programme } : {}),
      ...(params.batch ? { batch: params.batch } : {}),
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: "insensitive" } },
              { email: { contains: params.search, mode: "insensitive" } },
              { rollNo: { contains: params.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    include: { user: { select: { id: true, status: true } } },
    orderBy: { name: "asc" },
  });
  return withCurrentDiplomas(students);
}

/** A student's record plus their registrations grouped by term, newest first. */
export async function getStudent(id: number) {
  const found = await prisma.student.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, status: true } },
      enrolledSections: { include: { department: { select: { id: true, name: true, code: true } } } },
      documents: { select: documentSelect, orderBy: { createdAt: "asc" } },
    },
  });
  if (!found) {
    throw notFoundError("Student not found.");
  }
  const [[student], batchYears, enrollments] = await Promise.all([
    withCurrentDiplomas([found]),
    getBatchYears(),
    prisma.enrollment.findMany({
      where: { studentId: id },
      include: {
        registration: true,
        course: { include: { department: { select: { name: true, code: true } } } },
        section: { select: { id: true, label: true, batch: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const batchYear = batchYears.get(student.batch) ?? null;

  const links = enrollments.length
    ? await prisma.sectionCourse.findMany({
        where: { OR: enrollments.map((e) => ({ sectionId: e.sectionId, courseId: e.courseId })) },
        include: {
          teacher: { select: { id: true, name: true, email: true } },
          classroom: { select: { id: true } },
        },
      })
    : [];
  const linkFor = new Map(links.map((link) => [`${link.sectionId}-${link.courseId}`, link]));

  const groups = new Map<
    string,
    {
      semester: string;
      year: number;
      semesterNumber: number | null;
      diploma: { name: string; code: string };
      courses: unknown[];
    }
  >();
  for (const e of enrollments) {
    const key = `${e.registration.semester}-${e.registration.year}`;
    if (!groups.has(key)) {
      groups.set(key, {
        semester: e.registration.semester,
        year: e.registration.year,
        semesterNumber: computeStudentSemester(batchYear, e.registration.semester, e.registration.year),
        diploma: { name: e.course.department.name, code: e.course.department.code },
        courses: [],
      });
    }
    const link = linkFor.get(`${e.sectionId}-${e.courseId}`);
    groups.get(key)!.courses.push({
      enrollmentId: e.id,
      id: e.course.id,
      code: e.course.code,
      name: e.course.name,
      creditHours: e.course.creditHours,
      section: e.section,
      teacher: link?.teacher ?? null,
      classroomId: link?.classroom?.id ?? null,
      grade: e.publishedGrade,
    });
  }
  return {
    student,
    groups: [...groups.values()].sort(
      (a, b) => comparePeriods(b, a),
    ),
  };
}

export async function assertStudentUnique(fields: { email?: string; cnic?: string; rollNo?: string }, exceptId?: number) {
  const or = Object.entries(fields)
    .filter(([, value]) => value)
    .map(([key, value]) => ({ [key]: value }));
  if (or.length === 0) {
    return;
  }
  const clash = await prisma.student.findFirst({
    where: { ...(exceptId ? { id: { not: exceptId } } : {}), OR: or },
  });
  if (clash) {
    throw conflictError("A student with this email, CNIC, or roll number already exists.");
  }
}

/** A program's own batch takes students of its main programme only, in a section it has. */
async function assertPlacement(student: { programme: string; batch: string; section: string }, db: Prisma.TransactionClient) {
  const batch = await findProgramBatch(student.batch, db);
  if (!batch) {
    return; // a shared batch
  }
  if (batch.department!.category !== student.programme) {
    const message = `Batch ${batch.name} isn't in the student's main programme.`;
    throw badRequest(message, { batch: [message] });
  }
  const sections = await db.section.count({
    where: { batch: batch.name, label: { equals: student.section, mode: "insensitive" } },
  });
  if (sections === 0) {
    const message = `Batch ${batch.name} has no section ${student.section}.`;
    throw badRequest(message, { section: [message] });
  }
}

/**
 * What a student leaves behind when they move out of a program's batch that
 * hasn't finished: their registrations there, if nothing has been recorded or
 * paid yet; otherwise they can't move. A finished batch stays on their record.
 */
async function registrationsToLeave(student: { id: number; name: string; batch: string }) {
  const batch = await findProgramBatch(student.batch);
  if (!batch?.registration || dateToDay(batch.endsOn!) < instituteToday()) {
    return null;
  }
  const where = { studentId: student.id, registrationId: batch.registration.id };
  const [enrollments, paid, recorded] = await Promise.all([
    prisma.enrollment.findMany({ where, select: { courseId: true, sectionId: true } }),
    prisma.challan.count({ where: { ...where, payments: { some: { status: { not: "REJECTED" } } } } }),
    prisma.enrollment.count({
      where: { ...where, OR: [{ attendance: { some: {} } }, { marks: { some: {} } }, { assessmentFiles: { some: {} } }, { publishedGrade: { not: null } }] },
    }),
  ]);
  if (paid || recorded) {
    const message = `${student.name} already has attendance, marks or a payment in batch ${batch.name}, so they can't move until it finishes.`;
    throw badRequest(message, { batch: [message] });
  }
  return enrollments.length ? { where, enrollments, receipts: await receiptKeys(where), batch: batch.name } : null;
}

/** The student's record, documents and login. `db` may be a transaction. */
export async function insertStudent(
  db: Prisma.TransactionClient,
  input: z.infer<typeof createStudentSchema>,
  documents: Prisma.StudentDocumentCreateWithoutStudentInput[],
) {
  await assertPlacement(input, db);
  const { userId, login } = await ensureLoginFor(input, UserRole.STUDENT, db);
  const student = await db.student.create({ data: { ...input, userId, documents: { create: documents } } });
  return { student, login };
}

export async function createStudent(input: z.infer<typeof createStudentSchema>, documents: DocumentChanges) {
  assertCnicImages(documents);
  await assertStudentUnique({ email: input.email, cnic: input.cnic, rollNo: input.rollNo });
  const { student, login } = await withStoredDocuments(documents.uploads, (rows) => insertStudent(prisma, input, rows));
  await syncEnrolledSection(student.id);
  return { student, login };
}

export async function updateStudent(id: number, input: z.infer<typeof updateStudentSchema>, documents: DocumentChanges) {
  const target = await prisma.student.findUnique({ where: { id } });
  if (!target) {
    throw notFoundError("Student not found.");
  }
  await assertStudentUnique(
    {
      email: input.email !== target.email ? input.email : undefined,
      cnic: input.cnic !== target.cnic ? input.cnic : undefined,
      rollNo: input.rollNo !== target.rollNo ? input.rollNo : undefined,
    },
    id,
  );
  const placement = {
    programme: input.programme ?? target.programme,
    batch: input.batch ?? target.batch,
    section: input.section ?? target.section,
  };
  const moved = placement.batch !== target.batch;
  if (moved || placement.programme !== target.programme || placement.section !== target.section) {
    await assertPlacement(placement, prisma);
  }
  const leaving = moved ? await registrationsToLeave(target) : null;
  const dropped = await documentsToDrop(id, documents);
  const student = await withStoredDocuments(documents.uploads, (rows) =>
    prisma.$transaction(async (tx) => {
      if (leaving) {
        await tx.enrollment.deleteMany({ where: leaving.where });
        await tx.challan.deleteMany({ where: leaving.where });
      }
      return tx.student.update({
        where: { id },
        data: { ...input, documents: { deleteMany: { id: { in: dropped.map((d) => d.id) } }, create: rows } },
      });
    }),
  );
  await deleteStoredUploads(dropped.map((d) => d.storageKey));
  await syncEnrolledSection(student.id);
  await syncLogin(student.userId, student);
  if (leaving) {
    await deleteStoredUploads(leaving.receipts);
    await syncClassroomsFor(leaving.enrollments);
  }
  return { student, leftBatch: leaving?.batch ?? null };
}

export async function deleteStudent(id: number, heirId: string) {
  const target = await prisma.student.findUnique({
    where: { id },
    include: {
      documents: { select: { storageKey: true } },
      enrollments: { select: { assessmentFiles: { select: { storageKey: true } } } },
    },
  });
  if (!target) {
    throw notFoundError("Student not found.");
  }
  // Their registrations go with them, so their classes lose them too.
  const pairs = await prisma.enrollment.findMany({
    where: { studentId: id },
    select: { courseId: true, sectionId: true },
    distinct: ["courseId", "sectionId"],
  });
  const receipts = await receiptKeys({ studentId: id });
  await deleteRecordAndLogin(target.userId, heirId, (tx) => tx.student.delete({ where: { id } }));
  await deleteStoredUploads([
    ...[...target.documents, ...target.enrollments.flatMap((e) => e.assessmentFiles)].map((f) => f.storageKey),
    ...receipts,
  ]);
  await syncClassroomsFor(pairs);
}

// ---- Section membership -----------------------------------------------------------------

export async function addStudentToSection(sectionId: number, studentId: number) {
  const [section, student] = await Promise.all([
    prisma.section.findUnique({
      where: { id: sectionId },
      include: { department: true, students: { select: { id: true } } },
    }),
    prisma.student.findUnique({ where: { id: studentId } }),
  ]);
  if (!section) {
    throw notFoundError("Section not found.");
  }
  if (!student) {
    throw notFoundError("Student not found.");
  }
  if (student.programme !== section.department.category) {
    throw badRequest("This section's diploma isn't part of the student's programme.");
  }
  if (student.batch !== section.batch) {
    throw badRequest(
      `Student's batch (${student.batch}) does not match this section's batch (${section.batch}).`,
    );
  }
  if (section.students.some((s) => s.id === studentId)) {
    throw conflictError("Student is already in this section.");
  }
  if (await findProgramBatch(student.batch)) {
    // One section at a time there: this moves them.
    await prisma.student.update({ where: { id: studentId }, data: { section: section.label } });
    await syncEnrolledSection(studentId);
    return;
  }
  await prisma.section.update({ where: { id: sectionId }, data: { students: { connect: { id: studentId } } } });
}

export async function removeStudentFromSection(sectionId: number, studentId: number) {
  const section = await prisma.section.findUnique({
    where: { id: sectionId },
    include: { students: { where: { id: studentId }, select: { id: true } } },
  });
  if (!section) {
    throw notFoundError("Section not found.");
  }
  if (section.students.length === 0) {
    throw notFoundError("Student is not in this section.");
  }
  await prisma.section.update({
    where: { id: sectionId },
    data: { students: { disconnect: { id: studentId } } },
  });
}
