import type { PaymentAccount } from "@portal/shared/academics/payments";
import { comparePeriods } from "@portal/shared/academics/terms";

import { prisma } from "@/lib/prisma";
import { getSystemSettings } from "@/lib/system-settings";

import { getBatchYears } from "../lib/batches";
import { dueOf, paidOf, syncAllChallans, syncChallan } from "../lib/challans";
import { getSelfStudent } from "../lib/self";
import { teacherPay } from "../lib/teacher-pay";
import { computeStudentSemester, diplomaForTerm, type Term } from "../lib/terms";

import { findReusedReferences, paymentSelect } from "./payment-service";

/**
 * Challans are kept up to date when their amount can change (registration,
 * course fees and discounts), so reading them is a plain query. This
 * recalculates the challans of every registration of the given courses.
 */
export async function syncChallansForCourses(courseIds: number[]) {
  if (courseIds.length === 0) return;
  const pairs = await prisma.enrollment.findMany({
    where: { courseId: { in: courseIds } },
    select: { studentId: true, registrationId: true },
    distinct: ["studentId", "registrationId"],
  });
  for (const { studentId, registrationId } of pairs) {
    await syncChallan(studentId, registrationId);
  }
}

export async function syncChallansForDiploma(departmentId: number) {
  const courses = await prisma.course.findMany({ where: { departmentId }, select: { id: true } });
  await syncChallansForCourses(courses.map((c) => c.id));
}

/** The admin "recalculate" action: every challan from scratch. */
export const recalculateAllChallans = syncAllChallans;

/** A student's own challans, newest first, with their programme semester, and the account to pay into. */
export async function getMyChallans(userId: string) {
  const student = await getSelfStudent(userId);
  const [challans, batchYears, settings] = await Promise.all([
    prisma.challan.findMany({
      where: { studentId: student.id },
      include: {
        registration: { select: { semester: true, year: true } },
        payments: { select: paymentSelect, orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    }),
    getBatchYears(),
    getSystemSettings(),
  ]);
  const batchYear = batchYears.get(student.batch) ?? null;
  const account: PaymentAccount = {
    bankName: settings.paymentBankName,
    title: settings.paymentAccountTitle,
    number: settings.paymentAccountNumber,
  };
  return {
    account,
    student: { name: student.name, rollNo: student.rollNo },
    challans: challans.map((c) => ({
      ...c,
      due: dueOf(c),
      semester: computeStudentSemester(batchYear, c.registration.semester, c.registration.year),
    })),
  };
}

/** Admin: every challan (filterable), with the student and the diploma that term was for. */
export async function listChallans(params: { status?: string; programme?: string; search?: string; studentId?: number }) {
  const challans = await prisma.challan.findMany({
    where: {
      ...(params.status ? { status: params.status } : {}),
      ...(params.studentId ? { studentId: params.studentId } : {}),
      student: {
        ...(params.programme ? { programme: params.programme } : {}),
        ...(params.search
          ? {
              OR: [
                { name: { contains: params.search, mode: "insensitive" } },
                { rollNo: { contains: params.search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
    },
    include: {
      registration: {
        select: {
          semester: true,
          year: true,
          batch: { select: { department: { select: { id: true, name: true, code: true, category: true, semester: true } } } },
        },
      },
      payments: { select: { ...paymentSelect, challanId: true, referenceKey: true, decidedByName: true }, orderBy: { createdAt: "desc" } },
      student: { select: { id: true, name: true, rollNo: true, programme: true, batch: true, section: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  const programmes = [...new Set(challans.map((c) => c.student.programme))];
  const [diplomas, batchYears, reused] = await Promise.all([
    prisma.department.findMany({
      where: { category: { in: programmes } },
      orderBy: [{ semester: "asc" }, { id: "asc" }],
      select: { id: true, name: true, code: true, category: true, semester: true },
    }),
    getBatchYears(),
    findReusedReferences(challans.flatMap((c) => c.payments.filter((p) => p.status === "PENDING"))),
  ]);
  const totals = { UNPAID: 0, PENDING_APPROVAL: 0, PAID: 0 };
  for (const c of challans) {
    totals.PAID += paidOf(c);
    totals[c.status === "PENDING_APPROVAL" ? "PENDING_APPROVAL" : "UNPAID"] += dueOf(c);
  }
  return {
    totals,
    challans: challans
      .map((c) => {
        const batchYear = batchYears.get(c.student.batch) ?? null;
        const { batch, ...term } = c.registration;
        return {
          ...c,
          due: dueOf(c),
          payments: c.payments.map(({ challanId: _challan, referenceKey: _key, ...p }) => ({ ...p, usedBefore: reused.get(p.id) ?? [] })),
          registration: term,
          semester: computeStudentSemester(batchYear, term.semester, term.year),
          diploma:
            batch?.department ??
            diplomaForTerm(
              diplomas.filter((d) => d.category === c.student.programme),
              batchYear,
              term as Term,
            ),
        };
      })
      .sort(
        (a, b) =>
          comparePeriods(b.registration, a.registration),
      ),
  };
}

/** Admin: every teacher's pay (permanent salary or credit hours taught x rate). */
export async function teachersPay() {
  const teachers = await prisma.teacher.findMany({
    include: {
      sectionCourses: {
        include: {
          course: { select: { id: true, code: true, name: true, creditHours: true } },
          section: { select: { id: true, label: true, batch: true } },
        },
        orderBy: [{ course: { code: "asc" } }, { section: { batch: "asc" } }, { section: { label: "asc" } }],
      },
    },
    orderBy: { name: "asc" },
  });
  return teachers.map((t) => ({
    id: t.id,
    name: t.name,
    email: t.email,
    programme: t.programme,
    type: t.type,
    salary: t.salary,
    ratePerCreditHour: t.ratePerCreditHour,
    courses: t.sectionCourses.map((sc) => ({ id: sc.id, course: sc.course, section: sc.section })),
    ...teacherPay(t),
  }));
}
