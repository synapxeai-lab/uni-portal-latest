import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { batchPrefix, batchStatus } from "@portal/shared/academics/programs";
import { addDays, instituteToday } from "@portal/shared/sales/dates";

import { prisma } from "@/lib/prisma";

import { type ApiSession, PROGRAM_FIELDS, signIn, unique } from "./helpers/api";

interface Batch {
  name: string;
  startsOn: string;
  endsOn: string;
  sections: number;
  courses: number;
  students: number;
  department: { id: number };
}
interface Program {
  id: number;
  code: string;
  batches: { name: string }[];
  sections: { id: number; batch: string; label: string; courseLinks: { courseId: number; classroom?: unknown }[] }[];
}

/** A program is offered as often as the institute likes; every run is its own batch. */
describe("batches of a program", () => {
  let admin: ApiSession;
  let category: { id: number; key: string };
  let program: Program;
  let other: Program;
  const dates = { startsOn: "2027-02-01", endsOn: "2027-07-31" };

  const addProgram = async (code: string, extra = {}) =>
    (
      await admin.post<{ department: Program }>("/departments", {
        name: unique("Award in Batches"), code: unique(code), color: "#000", bg: "#fff", ...PROGRAM_FIELDS, category: category.key, ...extra,
      })
    ).data.department;
  const load = async (id: number) => (await admin.get<{ department: Program }>(`/departments/${id}`)).data.department;
  const list = async (id: number) =>
    (await admin.get<{ batches: Batch[] }>("/program-batches")).data.batches.filter((b) => b.department.id === id);
  const add = (body: object) => admin.post<{ batch: { name: string }; message: string }>("/program-batches", body);
  const addCourse = async (id: number, code: string) =>
    (await admin.post<{ course: { id: number; status: string } }>("/courses", { departmentIds: [id], name: `Course ${code}`, code, creditHours: 3 })).data.course;
  const coursesOf = (p: Program, batch: string) => p.sections.filter((s) => s.batch === batch).map((s) => s.courseLinks.map((l) => l.courseId).sort());

  beforeAll(async () => {
    admin = await signIn("admin");
    category = (
      await admin.post<{ category: { id: number; key: string } }>("/programme-categories", { label: `${unique("Batch")} Programmes`, description: "d" })
    ).data.category;
    program = await addProgram("PB");
    other = await addProgram("PO");
  });

  afterAll(async () => {
    for (const p of [program, other]) if (p) await admin.delete(`/departments/${p.id}`);
    if (category) await admin.delete(`/programme-categories/${category.id}`);
    await prisma.$disconnect();
  });

  it("has no batch until one is added, then ends it when the program's timeframe is up", async () => {
    expect(await list(program.id)).toEqual([]);
    // 6 months; an end date sent along is ignored.
    const first = await add({ departmentId: program.id, startsOn: "2027-01-04", endsOn: "2030-01-01" });
    expect(first.status).toBe(201);
    expect(first.data.message).toMatch(/added with Section A and 0 courses\.$/);
    expect(await list(program.id)).toMatchObject([
      { name: `${batchPrefix("2027-01-04", program.code)}-01`, startsOn: "2027-01-04", endsOn: "2027-07-03", sections: 1, courses: 0, students: 0 },
    ]);
  });

  it("asks for the timeframe of an older program that has none, and saves it", async () => {
    const old = await addProgram("OLD");
    try {
      await prisma.department.update({ where: { id: old.id }, data: { durationCount: null, durationUnit: null } });
      const refused = await add({ departmentId: old.id, startsOn: "2027-01-04" });
      expect(refused.status).toBe(400);
      expect(Object.keys((refused.body as { fieldErrors?: object }).fieldErrors ?? {}).sort()).toEqual(["durationCount", "durationUnit"]);
      expect((await add({ departmentId: old.id, startsOn: "2027-01-04", durationCount: 6, durationUnit: "" })).status).toBe(400);
      expect((await add({ departmentId: old.id, startsOn: "2027-01-04", durationCount: 6, durationUnit: "WEEKS" })).status).toBe(201);
      // The saved timeframe counts from now on, whatever is sent.
      expect((await add({ departmentId: old.id, startsOn: "2027-03-01", durationCount: 2, durationUnit: "MONTHS" })).status).toBe(201);
      expect((await list(old.id)).map((b) => b.endsOn)).toEqual(["2027-04-11", "2027-02-14"]);
      expect(await load(old.id)).toMatchObject({ durationCount: 6, durationUnit: "WEEKS" });
    } finally {
      await admin.delete(`/departments/${old.id}`);
    }
  });

  it("offers a program again in the same year, overlapping, with the next number", async () => {
    const course = await addCourse(program.id, "PB-1");
    expect(course.status).toBe("ACTIVE");
    const second = await add({ departmentId: program.id, ...dates });
    expect(second.status).toBe(201);
    expect(second.data.batch.name).toMatch(/-02$/);
    expect(second.data.message).toMatch(/added with Section A and 1 course\.$/);
    const saved = await load(program.id);
    // The first batch got the course when it was added, the second when the batch was.
    for (const { name } of saved.batches) expect(coursesOf(saved, name)).toEqual([[course.id]]);
    const classrooms = await prisma.classroom.count({ where: { sectionCourse: { courseId: course.id } } });
    expect(classrooms).toBe(2);
    // Another program counts on its own; another year starts again at 01.
    expect((await add({ departmentId: other.id, ...dates })).data.batch.name).toBe(`${batchPrefix(dates.startsOn, other.code)}-01`);
    expect((await add({ departmentId: other.id, startsOn: "2028-01-03" })).data.batch.name).toMatch(/^2028-.*-01$/);
  });

  it("gives an added section the batch's courses, and keeps batches to their own program", async () => {
    const { name } = (await load(program.id)).batches[0];
    expect((await admin.post("/sections", { departmentId: other.id, batch: name })).status).toBe(400);
    expect((await admin.post("/sections", { departmentId: program.id, batch: "No such batch" })).status).toBe(400);
    const course = (await load(program.id)).sections.find((s) => s.batch === name)!.courseLinks[0];
    expect((await admin.post("/offerings", { departmentId: other.id, courseId: course.courseId, batch: name })).status).toBe(400);
    const added = await admin.post<{ section: { label: string } }>("/sections", { departmentId: program.id, batch: name });
    expect(added.data.section.label).toBe("B");
    expect(coursesOf(await load(program.id), name)).toEqual([[course.courseId], [course.courseId]]);
  });

  it("leaves a finished batch as it was when the program gets a new course", async () => {
    const today = instituteToday();
    const ending = async (endsOn: string) => {
      const { name } = (await add({ departmentId: other.id, startsOn: addDays(today, -60) })).data.batch;
      await admin.put(`/program-batches/${encodeURIComponent(name)}`, { startsOn: addDays(today, -60), endsOn });
      return name;
    };
    const finished = await ending(addDays(today, -1));
    const lastDay = await ending(today);
    const course = await addCourse(other.id, "PO-1");
    const saved = await load(other.id);
    expect(coursesOf(saved, finished)).toEqual([[]]);
    expect(coursesOf(saved, lastDay)).toEqual([[course.id]]);
  });

  it("changes dates but not the name, and checks what is entered", async () => {
    const { name } = (await load(program.id)).batches[0];
    const path = `/program-batches/${encodeURIComponent(name)}`;
    expect((await admin.put(path, { startsOn: "2028-01-10", endsOn: "2028-02-20" })).status).toBe(200);
    expect((await list(program.id)).find((b) => b.name === name)).toMatchObject({ startsOn: "2028-01-10", endsOn: "2028-02-20" });
    for (const wrong of [{ startsOn: "" }, { endsOn: dates.startsOn }, { endsOn: "2027-01-01" }, { startsOn: "2027-02-30" }, { startsOn: "0027-02-01" }]) {
      expect((await admin.put(path, { ...dates, ...wrong })).status).toBe(400);
    }
    for (const startsOn of ["", "2027-02-30", "0027-02-01", undefined]) {
      expect((await add({ departmentId: program.id, startsOn })).status).toBe(400);
    }
    expect((await add({ ...dates })).status).toBe(400);
    expect((await add({ departmentId: 999999, ...dates })).status).toBe(404);
    expect((await admin.put("/program-batches/2026", dates)).status).toBe(404);
  });

  it("never reuses a number, even after a delete or when several are added at once", async () => {
    const last = (await add({ departmentId: program.id, ...dates })).data.batch.name;
    expect((await admin.delete(`/program-batches/${encodeURIComponent(last)}`)).status).toBe(200);
    expect((await load(program.id)).sections.some((s) => s.batch === last)).toBe(false);
    const names = (await Promise.all([1, 2, 3, 4].map(() => add({ departmentId: program.id, ...dates })))).map((r) => r.data.batch.name);
    expect(new Set([...names, last]).size).toBe(5);
  });

  it("won't delete a batch that has a student", async () => {
    const saved = await load(program.id);
    const section = saved.sections.find((s) => s.batch === saved.batches[0].name)!;
    const student = await prisma.student.findFirstOrThrow();
    await prisma.section.update({ where: { id: section.id }, data: { students: { connect: { id: student.id } } } });
    const path = `/program-batches/${encodeURIComponent(section.batch)}`;
    try {
      const refused = await admin.delete(path);
      expect(refused.status).toBe(409);
      expect(JSON.stringify(refused.body)).toContain("still has 1 student.");
    } finally {
      await prisma.section.update({ where: { id: section.id }, data: { students: { disconnect: { id: student.id } } } });
    }
  });

  it("keeps the shared yearly batches separate", async () => {
    const { name } = (await load(program.id)).batches[0];
    const shared = await admin.get<{ batches: string[] }>("/batches");
    expect(shared.data.batches).toContain("2026");
    expect(shared.data.batches).not.toContain(name);
    expect((await admin.delete(`/batches/${encodeURIComponent(name)}`)).status).toBe(404);
  });

  it("is for admins only", async () => {
    for (const role of ["teacher", "student"] as const) {
      const user = await signIn(role);
      expect((await user.get("/program-batches")).status).toBe(403);
      expect((await user.post("/program-batches", { departmentId: program.id, ...dates })).status).toBe(403);
    }
  });

  it("tells upcoming, running and finished apart by day", () => {
    const status = (today: string) => batchStatus("2027-01-04", "2027-02-14", today);
    expect(["2027-01-03", "2027-01-04", "2027-02-14", "2027-02-15"].map(status)).toEqual(["UPCOMING", "RUNNING", "RUNNING", "FINISHED"]);
    expect(batchPrefix("2027-01-04", "dtm 2")).toBe("2027-DTM-2");
  });
});
