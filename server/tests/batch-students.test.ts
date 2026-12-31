import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { defaultRegisterBy } from "@portal/shared/academics/programs";
import { addDays, instituteToday } from "@portal/shared/sales/dates";

import { prisma } from "@/lib/prisma";

import { ApiSession, bankPayment, PROGRAM_FIELDS, signIn, unique, withCnic } from "./helpers/api";

interface Course {
  id: number;
  code: string;
  registered: boolean;
  defaultSectionId: number;
  sections: { id: number; label: string }[];
}
interface MyRegistration {
  registrationOpen: boolean;
  registration: { semester: string };
  diploma: { id: number };
  creditLimit: number | null;
  creditsUsed: number;
  registerBy: string;
  message: string | null;
  courses: Course[];
}
interface Student {
  id: number;
  batch: string;
  section: string;
  ownBatch: boolean;
  currentDiploma: { id: number } | null;
  enrolledSections: { id: number; batch: string; label: string }[];
}
interface Challan {
  id: number;
  amount: number;
  status: string;
  registration: { semester: string; year: number };
}

const cnic = () => `${10000 + Math.floor(Math.random() * 89999)}-${String(Date.now()).slice(-7)}-${Math.floor(Math.random() * 9)}`;

/** A student admitted to a batch of a program is offered all its courses and registers for them alone. */
describe("students of a program's batch", () => {
  const today = instituteToday();
  const programs: number[] = [];
  const students: number[] = [];
  let admin: ApiSession;
  let category: { id: number; key: string };
  let program: number;
  let batch: string;
  let courseIds: number[];

  const addProgram = async () => {
    const { department } = (
      await admin.post<{ department: { id: number } }>("/departments", {
        name: unique("Award in Joining"), code: unique("BS"), color: "#000", bg: "#fff", discountRate: 10, ...PROGRAM_FIELDS, category: category.key,
      })
    ).data;
    programs.push(department.id);
    return department.id;
  };
  const addCourse = async (departmentId: number) =>
    (
      await admin.post<{ course: { id: number } }>("/courses", { departmentIds: [departmentId], name: "Course", code: unique("BC"), creditHours: 15, fee: 1000 })
    ).data.course.id;
  const addBatch = async (departmentId: number, startsOn = addDays(today, 30)) =>
    (await admin.post<{ batch: { name: string } }>("/program-batches", { departmentId, startsOn })).data.batch.name;
  const form = (placement: object) => ({
    name: "Batch Student", rollNo: unique("BST"), email: `${unique("bst")}@eithm.edu.pk`, phone: "0300", address: "Lahore", cnic: cnic(), dob: "2005-01-01",
    gender: "FEMALE", lastQualification: "FSc", passingYear: 2024, grade: "A", university: "BISE", programme: category.key, batch, section: "A",
    guardianName: "G", guardianContact: "0300", guardianCnic: cnic(), guardianRelationship: "Mother", guardianEmail: "g@example.com",
    ...placement,
  });
  const admit = async (placement: object = {}) => {
    const { student, login } = (
      await admin.post<{ student: { id: number }; login: { email: string; password: string } }>("/students", withCnic(form(placement)))
    ).data;
    students.push(student.id);
    return { id: student.id, session: await new ApiSession().firstLogin(login.email, login.password) };
  };
  const page = async (session: ApiSession) => (await session.get<MyRegistration>("/my/registration")).data;
  const register = (session: ApiSession, course: Course) =>
    session.post("/my/registration", { courseId: course.id, sectionId: course.defaultSectionId });
  const record = async (id: number) => (await admin.get<{ student: Student; groups: { semester: string; semesterNumber: number | null; courses: { id: number; classroomId: string | null }[] }[] }>(`/students/${id}`)).data;
  const challans = async (session: ApiSession) => (await session.get<{ challans: Challan[] }>("/my/challans")).data.challans;
  const setRegisterBy = (name: string, startsOn: string, registerBy: string) =>
    admin.put(`/program-batches/${name}`, { startsOn, endsOn: addDays(today, 200), registerBy });

  beforeAll(async () => {
    admin = await signIn("admin");
    category = (
      await admin.post<{ category: { id: number; key: string } }>("/programme-categories", { label: `${unique("Joining")} Programmes`, description: "d" })
    ).data.category;
    program = await addProgram();
    courseIds = [];
    for (let i = 0; i < 3; i += 1) courseIds.push(await addCourse(program));
    batch = await addBatch(program);
  });

  afterAll(async () => {
    for (const id of students) await admin.delete(`/students/${id}`);
    for (const id of programs) await admin.delete(`/departments/${id}`);
    if (category) await admin.delete(`/programme-categories/${category.id}`);
    await prisma.$disconnect();
  });

  it("gives students at least a week to register", () => {
    expect(defaultRegisterBy("2027-03-01", "2027-06-01", "2027-01-01")).toBe("2027-03-01");
    expect(defaultRegisterBy("2027-01-01", "2027-06-01", "2027-01-01")).toBe("2027-01-08");
    expect(defaultRegisterBy("2026-12-01", "2027-01-03", "2027-01-01")).toBe("2027-01-03");
  });

  it("offers every course of the program and lets the student register for all of them", async () => {
    const { id, session } = await admit();
    const { student } = await record(id);
    expect(student).toMatchObject({ ownBatch: true, currentDiploma: { id: program }, enrolledSections: [{ batch, label: "A" }] });

    const before = await page(session);
    expect(before).toMatchObject({ registrationOpen: true, registration: { semester: batch }, diploma: { id: program }, creditLimit: null, registerBy: addDays(today, 30) });
    expect(before.courses.map((c) => c.id).sort()).toEqual([...courseIds].sort());
    expect(before.courses.every((c) => !c.registered && c.defaultSectionId === student.enrolledSections[0].id)).toBe(true);
    // Nothing is registered or charged until they do it themselves.
    expect(await challans(session)).toEqual([]);

    const complete = async () => (await session.get<{ registrationComplete: boolean }>("/university/summary")).data.registrationComplete;
    expect(await complete()).toBe(false);
    // 45 credit hours: past the limit shared terms have.
    expect((await register(session, before.courses[0])).status).toBe(201);
    expect((await register(session, before.courses[0])).status).toBe(409);
    expect((await challans(session))[0].amount).toBe(1000);
    expect(await complete()).toBe(false); // two still to go
    for (const course of before.courses.slice(1)) expect((await register(session, course)).status).toBe(201);
    expect(await page(session)).toMatchObject({ creditsUsed: 45 });
    expect(await complete()).toBe(true);

    // One challan for the batch, with the whole program's 10% discount.
    expect(await challans(session)).toMatchObject([{ amount: 2700, status: "UNPAID", registration: { semester: batch, year: Number(batch.slice(0, 4)) } }]);
    const listed = (await admin.get<{ challans: { diploma: { id: number }; semester: number | null }[] }>(`/challans?studentId=${id}`)).data.challans;
    expect(listed).toMatchObject([{ diploma: { id: program }, semester: null }]);

    const { groups } = await record(id);
    expect(groups).toMatchObject([{ semester: batch, semesterNumber: null, courses: { length: 3 } }]);
    const room = groups[0].courses[0].classroomId;
    expect((await session.get(`/classrooms/${room}`)).status).toBe(200);
    for (const path of ["/my/courses", "/my/marks", "/my/attendance"]) {
      expect((await session.get<{ groups: object[] }>(path)).data.groups, path).toMatchObject([{ semester: batch, courses: { length: 3 } }]);
    }
    expect((await session.get("/my/transcript")).data).toMatchObject({ semesters: [{ semester: batch }] });
    expect((await session.get("/university/summary")).data).toMatchObject({
      semester: { semester: batch }, registration: { semester: batch, status: "ACTIVE" }, profile: { diploma: { code: expect.stringContaining("BS-") }, semester: null, batch }, registeredCredits: 45,
    });
  });

  it("offers a course added to the program later", async () => {
    const own = await addProgram();
    const name = await addBatch(own);
    const { session } = await admit({ batch: name });
    expect(await page(session)).toMatchObject({ courses: [], message: expect.stringContaining("has no courses yet") });
    const course = await addCourse(own);
    expect((await page(session)).courses.map((c) => c.id)).toEqual([course]);
  });

  it("closes registration after the batch's last day, until an admin moves it", async () => {
    const own = await addProgram();
    await addCourse(own);
    const name = await addBatch(own, addDays(today, -20));
    const { session } = await admit({ batch: name });
    const { courses, registerBy } = await page(session);
    expect(registerBy).toBe(addDays(today, 7));
    expect((await setRegisterBy(name, addDays(today, -20), addDays(today, -1))).status).toBe(200);
    expect(await page(session)).toMatchObject({ registrationOpen: false, courses: [], message: expect.stringContaining(`Registration for batch ${name} closed on`) });
    expect((await register(session, courses[0])).status).toBe(400);
    // Open through the last day itself.
    expect((await setRegisterBy(name, addDays(today, -20), today)).status).toBe(200);
    expect((await register(session, courses[0])).status).toBe(201);
    const late = await setRegisterBy(name, addDays(today, -20), addDays(today, 201));
    expect(late.body).toHaveProperty("fieldErrors.registerBy");
  });

  it("refuses another batch's courses, and a batch that doesn't fit the student", async () => {
    const own = await addProgram();
    await addCourse(own);
    const name = await addBatch(own);
    const { id, session } = await admit();
    const other = await admit({ batch: name });
    const foreign = (await page(other.session)).courses[0];
    expect((await register(session, foreign)).status).toBe(400);

    const attempt = async (placement: object) => (await admin.post("/students", withCnic(form(placement)))).body;
    expect(await attempt({ programme: "CULINARY" })).toHaveProperty("fieldErrors.batch");
    expect(await attempt({ section: "Z" })).toHaveProperty("fieldErrors.section");
    expect(await attempt({ batch: "2027-NOPE-01" })).toHaveProperty("fieldErrors.batch");
    expect((await admin.put(`/students/${id}`, { section: "Z" })).body).toHaveProperty("fieldErrors.section");
    // The program can't be deleted under its students.
    expect((await admin.delete(`/departments/${own}`)).status).toBe(409);
  });

  it("moves a student to another section or batch, but not away from marks or a payment", async () => {
    const own = await addProgram();
    await addCourse(own);
    const name = await addBatch(own);
    const { id, session } = await admit();
    await admin.post("/sections", { departmentId: program, batch });
    expect((await admin.put(`/students/${id}`, { section: "B" })).status).toBe(200);
    expect((await record(id)).student.enrolledSections).toMatchObject([{ batch, label: "B" }]);
    const sectionA = await prisma.section.findFirstOrThrow({ where: { batch, label: "A" } });
    expect((await admin.post(`/sections/${sectionA.id}/students`, { studentId: id })).status).toBe(200);
    expect((await record(id)).student).toMatchObject({ section: "A", enrolledSections: [{ batch, label: "A" }] });

    await register(session, (await page(session)).courses[0]);
    const moved = await admin.put<{ message: string }>(`/students/${id}`, { batch: name });
    expect(moved.data.message).toContain("need to register again");
    expect(await challans(session)).toEqual([]);
    expect(await record(id)).toMatchObject({ groups: [], student: { batch: name, enrolledSections: [{ batch: name }] } });

    await register(session, (await page(session)).courses[0]);
    const [challan] = await challans(session);
    expect((await session.post(`/my/challans/${challan.id}/pay`, bankPayment(challan.amount))).status).toBe(200);
    const refused = await admin.put(`/students/${id}`, { batch });
    expect(refused.body).toHaveProperty("fieldErrors.batch");
    expect((await record(id)).groups).toHaveLength(1);
    // Other details still save.
    expect((await admin.put(`/students/${id}`, { phone: "0311" })).status).toBe(200);
  });

  it("keeps a finished batch on the student's record when they join another program", async () => {
    const own = await addProgram();
    await addCourse(own);
    const name = await addBatch(own);
    const { id, session } = await admit({ batch: name });
    await register(session, (await page(session)).courses[0]);
    await admin.put(`/program-batches/${name}`, { startsOn: addDays(today, -90), endsOn: addDays(today, -1) });
    expect((await admin.put(`/students/${id}`, { batch })).status).toBe(200);
    expect((await record(id)).groups).toMatchObject([{ semester: name, courses: { length: 1 } }]);
    expect((await page(session)).courses).toHaveLength(3);
  });

  it("leaves the shared terms alone", async () => {
    const { registrations } = (await admin.get<{ registrations: { semester: string }[] }>("/registrations")).data;
    expect(registrations.every((r) => ["SPRING", "SUMMER", "FALL"].includes(r.semester))).toBe(true);
    const { registration } = await prisma.batch.findUniqueOrThrow({ where: { name: batch }, include: { registration: true } });
    expect((await admin.put(`/registrations/${registration!.id}/end`)).status).toBe(404);
    const summary = (await admin.get<{ semester: { semester: string } | null }>("/university/summary")).data;
    expect(summary.semester?.semester ?? "FALL").not.toContain("-");
  });
});
