import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { addDays, dayToDate, instituteToday, startOfNextMonth, startOfWeek } from "@portal/shared/sales/dates";
import { phoneKey } from "@portal/shared/sales/leads";

import { buckets, getReport } from "@/features/sales/services/sales-report-service";
import { prisma } from "@/lib/prisma";

import { API_BASE, ApiSession, isStored, multipart, png, signIn, unique, upload } from "./helpers/api";

const today = instituteToday();
const phone = () => `03${Math.floor(1e8 + Math.random() * 8.9e8)}`;
const cnic = () => `${Math.floor(10000 + Math.random() * 89999)}-${String(Date.now()).slice(-7)}-${Math.floor(Math.random() * 9)}`;

interface Lead {
  id: number;
  stage: string;
  owner: { id: string } | null;
  nextFollowUpOn: string | null;
  lostReason: string | null;
  studentId: number | null;
  admissionForm: { status: string } | null;
}

let admin: ApiSession;
let umer: ApiSession;
let nida: ApiSession;
let lead: ApiSession;
let umerId: string;
let nidaId: string;

/** Leads made here, removed at the end. */
const created: number[] = [];
const newLead = async (session: ApiSession, extra: Record<string, unknown> = {}) => {
  const body = { studentName: unique("Lead"), phone: phone(), source: "PHONE", enquiredOn: today, ...extra };
  const { id } = (await session.post<{ lead: { id: number } }>("/sales/leads", body)).data.lead;
  created.push(id);
  return id;
};
const getLead = async (id: number) => (await admin.get<{ lead: Lead; activities: { type: string; text: string }[] }>(`/sales/leads/${id}`)).data;

beforeAll(async () => {
  [admin, lead, umer, nida] = await Promise.all([
    signIn("admin"),
    new ApiSession().login("hira.sales@eithm.edu.pk", "Sales@12345"),
    new ApiSession().login("umer.sales@eithm.edu.pk", "Sales@12345"),
    new ApiSession().login("nida.sales@eithm.edu.pk", "Sales@12345"),
  ]);
  umerId = (await umer.get<{ user: { id: string } }>("/auth/session")).data.user.id;
  nidaId = (await nida.get<{ user: { id: string } }>("/auth/session")).data.user.id;
});

afterAll(async () => {
  // Through the API, so documents go too; some tests have deleted theirs already.
  await Promise.all(created.map((id) => admin.delete(`/sales/leads/${id}`)));
  await prisma.notification.deleteMany({ where: { link: { in: created.flatMap((id) => [`/sales/leads/${id}`, `/sales/admissions/${id}`]) } } });
});

describe("sales dates and phone numbers", () => {
  it("counts days in Pakistan and weeks from Monday", () => {
    expect(instituteToday(new Date("2026-12-31T18:59:00Z"))).toBe("2026-12-31");
    expect(instituteToday(new Date("2026-12-31T19:00:00Z"))).toBe("2027-01-01");
    expect(startOfWeek("2026-12-29")).toBe("2026-12-28");
    expect(startOfWeek("2026-12-27")).toBe("2026-12-21");
    expect(startOfWeek("2026-12-28")).toBe("2026-12-28");
    expect(startOfNextMonth("2026-12-15")).toBe("2027-01-01");
    expect(startOfNextMonth("2028-01-31")).toBe("2028-02-01");
  });

  it("recognises one number however it is typed", () => {
    for (const typed of ["0300-1234567", "+92 300 1234567", "00923001234567", "923001234567", "3001234567"]) {
      expect(phoneKey(typed)).toBe("03001234567");
    }
    expect(phoneKey("042-35761234")).toBe("04235761234");
  });

  it("splits a period into days, weeks or months", () => {
    expect(buckets("2026-12-28", "2027-01-03")).toMatchObject({ unit: "day", starts: { length: 7 } });
    expect(buckets("2026-12-01", "2026-12-31")).toEqual({ unit: "week", starts: ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"] });
    expect(buckets("2026-01-01", "2026-12-31").starts).toHaveLength(12);
  });
});

describe("who can use the sales module", () => {
  it("keeps a Sales login out of everything else", async () => {
    const paths = [
      "/dashboard", "/classrooms", "/classrooms/archived", "/timetable", "/calendar?rangeStart=x&rangeEnd=y", "/search?q=ali", "/todo", "/review",
      "/students", "/students/1", "/teachers", "/programme-categories", "/batches", "/departments", "/courses", "/offerings", "/registrations/current",
      "/university/summary", "/attendance", "/attendance/1/1", "/marks/1/1", "/grades", "/teaching/offerings", "/challans", "/teachers-pay",
      "/my/courses", "/my/marks", "/my/challans", "/files/00000000-0000-0000-0000-000000000000", "/admin/users", "/admin/settings", "/admin/audit-logs",
      "/admin/rooms", "/scheduling/rooms", "/no-such-route",
    ];
    for (const path of paths) {
      expect([path, (await umer.get(path)).status]).toEqual([path, 403]);
      expect([path, (await lead.get(path)).status]).toEqual([path, 403]);
    }
    for (const path of ["/students", "/classrooms", "/admin/users"]) {
      expect([path, (await umer.post(path, {})).status]).toEqual([path, 403]);
    }
    // The path is matched as Express matches it: tricks with case or slashes open nothing.
    for (const path of ["/Students", "//students", "/sales/../students", "/account/../students", "/salesx"]) {
      expect((await umer.get(path)).status).not.toBe(200);
    }
    for (const path of ["/auth/session", "/account/profile", "/notifications?limit=5", "/sales/leads", "/sales/options"]) {
      expect([path, (await umer.get(path)).status]).toEqual([path, 200]);
    }
  });

  it("keeps teachers, students and signed-out visitors out of sales", async () => {
    const [teacher, student] = await Promise.all([signIn("teacher"), signIn("student")]);
    for (const path of ["/sales/leads", "/sales/options", `/sales/report?from=${today}&to=${today}`, "/sales/admissions"]) {
      expect((await teacher.get(path)).status).toBe(403);
      expect((await student.get(path)).status).toBe(403);
      expect((await new ApiSession().get(path)).status).toBe(401);
    }
  });

  it("lets a Sales Lead run the team, but not admit students or delete leads", async () => {
    const id = await newLead(umer);
    expect((await lead.put(`/sales/leads/${id}/stage`, { stage: "CONTACTED" })).status).toBe(200);
    expect((await lead.post(`/sales/leads/${id}/activities`, { type: "NOTE", text: "From the lead" })).status).toBe(201);
    expect((await lead.put(`/sales/leads/${id}/owner`, { ownerId: nidaId })).status).toBe(200);
    expect((await getLead(id)).lead.owner?.id).toBe(nidaId);
    const forUmer = await newLead(lead, { ownerId: umerId });
    expect((await getLead(forUmer)).lead.owner?.id).toBe(umerId);
    const exported = await lead.get<{ leads: Lead[] }>(`/sales/leads/export?owner=${umerId}`);
    expect(exported.data.leads.map((l) => l.id)).toContain(forUmer);
    const period = `from=2031-05-01&to=2031-05-31`;
    const mine = (await umer.get<{ team: { id: string }[] }>(`/sales/report?${period}`)).data.team;
    expect(mine.map((t) => t.id)).toEqual([umerId]);
    const team = (await lead.get<{ team: { id: string }[] }>(`/sales/report?${period}`)).data.team.map((t) => t.id);
    expect(team).toEqual(expect.arrayContaining([umerId, nidaId]));
    expect((await lead.put("/sales/targets", { month: "2031-05-01", targets: [{ userId: umerId, target: 3 }] })).status).toBe(200);
    await lead.put("/sales/targets", { month: "2031-05-01", targets: [{ userId: umerId, target: null }] });

    expect((await lead.delete(`/sales/leads/${id}`)).status).toBe(403);
    expect((await lead.get("/sales/admissions")).status).toBe(403);
    expect((await lead.get(`/sales/admissions/${id}`)).status).toBe(403);
    expect((await lead.post(`/sales/admissions/${id}/approve`, {})).status).toBe(403);
    expect((await lead.post(`/sales/admissions/${id}/return`, { note: "Fix it" })).status).toBe(403);
    expect((await lead.get(`/sales/admissions/${id}/documents/00000000-0000-0000-0000-000000000000`)).status).toBe(403);
  });

  it("keeps management from Sales Members", async () => {
    const id = await newLead(umer);
    expect((await umer.get("/sales/admissions")).status).toBe(403);
    expect((await umer.get(`/sales/admissions/${id}`)).status).toBe(403);
    expect((await umer.get(`/sales/admissions/${id}/documents/00000000-0000-0000-0000-000000000000`)).status).toBe(403);
    expect((await umer.post(`/sales/admissions/${id}/approve`, {})).status).toBe(403);
    expect((await umer.post(`/sales/admissions/${id}/return`, { note: "Fix it" })).status).toBe(403);
    expect((await umer.put("/sales/targets", { month: "2026-12-01", targets: [] })).status).toBe(403);
    expect((await umer.put(`/sales/leads/${id}/owner`, { ownerId: nidaId })).status).toBe(403);
    expect((await umer.delete(`/sales/leads/${id}`)).status).toBe(403);
    expect((await umer.post("/sales/leads", { studentName: "For Nida", phone: phone(), source: "PHONE", enquiredOn: today, ownerId: nidaId })).status).toBe(403);
  });
});

describe("leads", () => {
  it("belong to whoever adds them; colleagues can look but not change", async () => {
    const id = await newLead(umer, { nextFollowUpOn: today });
    expect((await getLead(id)).lead).toMatchObject({ stage: "NEW", owner: { id: umerId }, nextFollowUpOn: today });
    expect((await nida.get(`/sales/leads/${id}`)).status).toBe(200);
    expect((await nida.put(`/sales/leads/${id}/stage`, { stage: "CONTACTED" })).status).toBe(403);
    expect((await nida.post(`/sales/leads/${id}/activities`, { type: "CALL", text: "Hi" })).status).toBe(403);
    expect((await nida.put(`/sales/leads/${id}`, { studentName: "Taken", phone: phone(), source: "PHONE", enquiredOn: today })).status).toBe(403);
    expect((await nida.post(`/sales/leads/${id}/admission-link`)).status).toBe(403);
    expect((await admin.put(`/sales/leads/${id}/stage`, { stage: "CONTACTED" })).status).toBe(200);
  });

  it("move by hand only to New, Contacted, Visited and Lost", async () => {
    const id = await newLead(umer, { nextFollowUpOn: today });
    for (const stage of ["FORM_SENT", "ADMITTED"]) {
      expect((await umer.put(`/sales/leads/${id}/stage`, { stage })).status).toBe(400);
    }
    expect((await umer.put(`/sales/leads/${id}/stage`, { stage: "LOST" })).status).toBe(400);
    await umer.put(`/sales/leads/${id}/stage`, { stage: "LOST", lostReason: "Fees too high" });
    expect((await getLead(id)).lead).toMatchObject({ stage: "LOST", lostReason: "Fees too high", nextFollowUpOn: null });
    await umer.put(`/sales/leads/${id}/stage`, { stage: "VISITED" });
    const { lead, activities } = await getLead(id);
    expect(lead).toMatchObject({ stage: "VISITED", lostReason: null });
    expect(activities.map((a) => a.text)).toEqual(["Lost → Visited", "New → Lost: Fees too high", "Lead added"]);
  });

  it("log calls and set the next follow-up", async () => {
    const id = await newLead(umer);
    expect((await umer.post(`/sales/leads/${id}/activities`, { type: "CALL", text: "Asked about fees", nextFollowUpOn: addDays(today, 2) })).status).toBe(201);
    expect((await getLead(id)).lead.nextFollowUpOn).toBe(addDays(today, 2));
    await umer.post(`/sales/leads/${id}/activities`, { type: "NOTE", text: "Keeps the date" });
    expect((await getLead(id)).lead.nextFollowUpOn).toBe(addDays(today, 2));
    expect((await umer.post(`/sales/leads/${id}/activities`, { type: "CALL", text: "Past", nextFollowUpOn: addDays(today, -1) })).status).toBe(400);
    expect((await umer.post(`/sales/leads/${id}/activities`, { type: "STAGE", text: "Forged" })).status).toBe(400);
  });

  it("are reassigned by admins to active sales staff only", async () => {
    const id = await newLead(umer);
    expect((await admin.put(`/sales/leads/${id}/owner`, { ownerId: nidaId })).status).toBe(200);
    expect((await getLead(id)).lead.owner?.id).toBe(nidaId);
    expect((await umer.put(`/sales/leads/${id}/stage`, { stage: "CONTACTED" })).status).toBe(403);
    const teacherId = (await (await signIn("teacher")).get<{ user: { id: string } }>("/auth/session")).data.user.id;
    expect((await admin.put(`/sales/leads/${id}/owner`, { ownerId: teacherId })).status).toBe(400);
    const notifications = JSON.stringify((await nida.get("/notifications?limit=20")).data);
    expect(notifications).toContain(`/sales/leads/${id}`);
  });

  it("are found by phone, name and filters, and refuse bad input", async () => {
    const number = phone();
    const name = unique("Findme");
    const id = await newLead(umer, { studentName: name, phone: number, source: "EVENT" });
    const same = await nida.get<{ leads: { id: number }[] }>(`/sales/leads/same-phone?phone=${encodeURIComponent(`+92 ${number.slice(1)}`)}`);
    expect(same.data.leads.map((l) => l.id)).toEqual([id]);
    for (const query of [`search=${name}`, `search=${number}`, `search=${name}&source=EVENT&stage=NEW&owner=${umerId}&from=${today}&to=${today}`]) {
      const { data } = await admin.get<{ leads: { id: number }[]; total: number }>(`/sales/leads?${query}`);
      expect(data.leads.map((l) => l.id)).toEqual([id]);
    }
    expect((await admin.get<{ total: number }>(`/sales/leads?search=${name}&source=WEBSITE`)).data.total).toBe(0);
    const valid = { studentName: "Valid", phone: number, source: "PHONE", enquiredOn: today };
    for (const bad of [{ phone: "abc" }, { source: "TV" }, { enquiredOn: addDays(today, 1) }, { enquiredOn: "2026-02-30" }, { email: "nope" }, { programme: "NOPE" }, { studentName: " " }]) {
      expect((await umer.post("/sales/leads", { ...valid, ...bad })).status).toBe(400);
    }
  });

  it("are deleted by admins", async () => {
    const id = await newLead(umer);
    expect((await admin.delete(`/sales/leads/${id}`)).status).toBe(200);
    expect((await admin.get(`/sales/leads/${id}`)).status).toBe(404);
  });

  it("pass to the admin who deletes their owner's login", async () => {
    const email = `${unique("sales")}@eithm.edu.pk`;
    const { data } = await admin.post<{ user: { id: string }; temporaryPassword?: string }>("/admin/users", { name: "Temp Sales", email, role: "SALES" });
    const id = await newLead(admin, { ownerId: data.user.id });
    expect((await admin.delete(`/admin/users/${data.user.id}`)).status).toBe(200);
    const adminId = (await admin.get<{ user: { id: string } }>("/auth/session")).data.user.id;
    expect((await getLead(id)).lead.owner?.id).toBe(adminId);
  });

  it("import good rows, and report bad ones and repeats", async () => {
    const [a, b] = [phone(), phone()];
    await newLead(nida, { phone: b });
    const row = (studentName: string, number: string, extra = {}) => ({ studentName, phone: number, source: "WEBSITE", enquiredOn: "2026-11-05", ...extra });
    const name = unique("Import");
    const rows = [row(name, a), row("Repeat", a), row("Known", b), row("", phone()), row("Bad programme", phone(), { programme: "NOPE" }), { stage: "ADMITTED" }];
    const check = await umer.post<{ ready: number; problems: { row: number; duplicate: boolean }[] }>("/sales/leads/import", { rows, dryRun: true });
    expect(check.data.ready).toBe(1);
    expect(check.data.problems.map((p) => [p.row, p.duplicate])).toEqual([[1, true], [2, true], [3, false], [4, false], [5, false]]);
    expect((await admin.get<{ total: number }>(`/sales/leads?search=${name}`)).data.total).toBe(0);
    await umer.post("/sales/leads/import", { rows });
    const imported = (await admin.get<{ leads: Lead[] }>(`/sales/leads?search=${name}`)).data.leads;
    created.push(...imported.map((l) => l.id));
    expect(imported).toMatchObject([{ stage: "NEW", owner: { id: umerId } }]);
    expect((await umer.post("/sales/leads/import", { rows: Array(501).fill(rows[0]) })).status).toBe(400);
    const mine = await nida.get<{ leads: Lead[] }>(`/sales/leads/export?owner=${umerId}`);
    expect(new Set(mine.data.leads.map((l) => l.owner?.id))).toEqual(new Set([nidaId]));
  });
});

describe("sales report", () => {
  it("counts leads by enquiry day and admissions by admission day", async () => {
    // A past year nobody else's leads are in.
    const year = 2001 + Math.floor(Math.random() * 15);
    const d = (monthDay: string) => dayToDate(`${year}-${monthDay}`);
    const add = (ownerId: string, enquiredOn: Date, rest: object = {}) =>
      prisma.lead.create({ data: { studentName: "Report", phone: "1", phoneKey: "1", source: "EVENT", ownerId, enquiredOn, ...rest } });
    const leads = await Promise.all([
      add(umerId, d("03-31"), { stage: "ADMITTED", admittedOn: d("04-01") }), // generated in March, matured in April
      add(umerId, d("03-01")),
      add(umerId, d("02-28"), { stage: "ADMITTED", admittedOn: d("03-31") }), // generated in February, matured in March
      add(nidaId, d("03-15"), { source: "PHONE", stage: "LOST", lostReason: "No response", lostOn: d("03-20") }),
      add(nidaId, d("04-01")),
    ]);
    try {
      const asAdmin = { id: "-", role: "ADMIN" } as Parameters<typeof getReport>[1];
      const march = await getReport({ from: `${year}-03-01`, to: `${year}-03-31` }, asAdmin);
      expect(march.totals).toEqual({ generated: 3, matured: 1, lost: 1, converted: 1 });
      expect(march.trend.points.reduce((n, p) => n + p.generated, 0)).toBe(3);
      expect(march.trend.points.reduce((n, p) => n + p.matured, 0)).toBe(1);
      expect(march.sources).toEqual([{ source: "EVENT", generated: 2, converted: 1 }, { source: "PHONE", generated: 1, converted: 0 }]);
      expect(march.team.find((t) => t.id === umerId)).toMatchObject({ generated: 2, matured: 1, converted: 1, monthMatured: 1 });
      const april = await getReport({ from: `${year}-04-01`, to: `${year}-04-30` }, asAdmin);
      expect(april.totals).toEqual({ generated: 1, matured: 1, lost: 0, converted: 0 });
      const own = await getReport({ from: `${year}-03-01`, to: `${year}-03-31` }, { id: nidaId, role: "SALES" } as typeof asAdmin);
      expect(own.totals).toEqual({ generated: 1, matured: 0, lost: 1, converted: 0 });
      expect(own.team.map((t) => t.id)).toEqual([nidaId]);
    } finally {
      await prisma.lead.deleteMany({ where: { id: { in: leads.map((l) => l.id) } } });
    }
  });

  it("saves monthly targets", async () => {
    const month = "2030-05-01";
    expect((await admin.put("/sales/targets", { month, targets: [{ userId: umerId, target: 12 }] })).status).toBe(200);
    const read = async () =>
      (await admin.get<{ team: { id: string; target: number | null }[] }>("/sales/report?from=2030-05-01&to=2030-05-31")).data.team.find((t) => t.id === umerId)?.target;
    expect(await read()).toBe(12);
    expect((await admin.put("/sales/targets", { month, targets: [{ userId: umerId, target: -1 }] })).status).toBe(400);
    await admin.put("/sales/targets", { month, targets: [{ userId: umerId, target: null }] });
    expect(await read()).toBeNull();
    expect((await admin.get("/sales/report?from=2026-01-02&to=2026-01-01")).status).toBe(400);
  });
});

describe("admission by private link", () => {
  /** The parent's browser: no login, only the link's token. */
  const parent = async (token: string, body?: FormData) => {
    const response = await fetch(`${API_BASE}/admission`, {
      method: body ? "POST" : "GET",
      headers: { "x-admission-token": token, "X-Requested-With": "portal" },
      body,
    });
    return { status: response.status, body: await response.json() };
  };
  const link = async (id: number) => (await umer.post<{ token: string }>(`/sales/leads/${id}/admission-link`)).data.token;
  const answers = () => ({
    name: "Parent Entered",
    email: `${unique("parent")}@example.com`,
    phone: "0300-1112223",
    address: "Lahore",
    cnic: cnic(),
    dob: "2006-05-04",
    gender: "FEMALE",
    lastQualification: "FSc",
    passingYear: "2024",
    grade: "A",
    university: "BISE Lahore",
    programme: "TOURISM",
    guardianName: "G",
    guardianContact: "0300",
    guardianCnic: cnic(),
    guardianRelationship: "Father",
    guardianEmail: "g@example.com",
  });
  const image = (label: string, name = `${label}.png`) => upload(png(label), name, "image/png");
  const images = () => ({ cnicFront: image("front"), cnicBack: image("back") });
  const office = () => ({ rollNo: unique("R"), batch: "2026", section: "A" });

  it("goes from link to form, corrections and a student with their documents", async () => {
    const id = await newLead(umer);
    const token = await link(id);
    expect((await getLead(id)).lead).toMatchObject({ stage: "FORM_SENT", admissionForm: { status: "OPEN" } });

    const opened = await parent(token);
    expect(opened.body).toMatchObject({ submitted: false, documents: [], correctionNote: null });
    expect(JSON.stringify(opened.body)).not.toMatch(/owner|phone|token/i);

    const form = answers();
    expect((await parent(token, multipart(form))).status).toBe(400); // CNIC images missing
    const photo = `${unique("photo")}.png`;
    expect((await parent(token, multipart({ ...form, ...images(), photo: image("photo", photo) }))).status).toBe(201);
    expect((await parent(token)).body).toEqual({ submitted: true });
    expect((await parent(token, multipart({ ...form, ...images() }))).status).toBe(409);
    expect((await umer.post(`/sales/leads/${id}/admission-link`)).status).toBe(409);
    expect((await umer.put(`/sales/leads/${id}/stage`, { stage: "CONTACTED" })).status).toBe(409);
    expect(JSON.stringify((await umer.get(`/sales/leads/${id}`)).data)).not.toContain(form.cnic);

    // Sent back: the same link opens again with the answers, then only the back image changes.
    expect((await admin.post(`/sales/admissions/${id}/return`, { note: "CNIC back is blurred" })).status).toBe(200);
    const returned = await parent(token);
    expect(returned.body).toMatchObject({ correctionNote: "CNIC back is blurred", answers: { cnic: form.cnic, dob: "2006-05-04" }, documents: { length: 3 } });
    expect((await parent(token, multipart({ ...form, name: "Corrected Name", cnicBack: image("new-back") }))).status).toBe(201);

    const review = await admin.get<{ answers: Record<string, string>; documents: { id: string; type: string }[]; matches: unknown[] }>(`/sales/admissions/${id}`);
    expect(review.data.documents.map((x) => x.type).sort()).toEqual(["CNIC_BACK", "CNIC_FRONT", "PHOTO"]);
    const back = review.data.documents.find((x) => x.type === "CNIC_BACK")!;
    const file = await admin.file(`/sales/admissions/${id}/documents/${back.id}`);
    expect(file.bytes.equals(png("new-back"))).toBe(true);
    expect(file.headers.get("cache-control")).toBe("private, no-store");
    expect((await umer.file(`/sales/admissions/${id}/documents/${back.id}`)).status).toBe(403);

    // Two admins pressing Admit together make one student.
    const other = await signIn("admin");
    const body = { ...review.data.answers, ...office() };
    const results = await Promise.all([admin.post(`/sales/admissions/${id}/approve`, body), other.post(`/sales/admissions/${id}/approve`, body)]);
    expect(results.map((x) => x.status).sort()).toEqual([201, 409]);
    const { lead, activities } = await getLead(id);
    expect(lead).toMatchObject({ stage: "ADMITTED", admittedOn: today, admissionForm: { status: "APPROVED" } });
    expect(activities[0].text).toMatch(/^Admitted as/);
    const { student } = (await admin.get<{ student: { name: string; userId: string | null; documents: { id: string; type: string }[] } }>(`/students/${lead.studentId}`)).data;
    expect(student).toMatchObject({ name: "Corrected Name", userId: expect.any(String) });
    expect(student.documents).toHaveLength(3);
    const moved = student.documents.find((x) => x.type === "CNIC_BACK")!;
    expect((await admin.file(`/students/${lead.studentId}/documents/${moved.id}`)).bytes.equals(png("new-back"))).toBe(true);
    // The answers now live in the student record only.
    expect((await prisma.admissionForm.findUnique({ where: { leadId: id } }))?.answers).toBeNull();
    expect((await umer.put(`/sales/leads/${id}/stage`, { stage: "LOST", lostReason: "Other" })).status).toBe(409);

    await admin.delete(`/students/${lead.studentId}`);
    expect(await isStored("student-documents", photo)).toBe(false);
    expect((await getLead(id)).lead).toMatchObject({ stage: "ADMITTED", studentId: null });
  });

  it("refuses wrong, replaced, expired and cancelled links alike", async () => {
    const id = await newLead(umer);
    const first = await link(id);
    const second = await link(id);
    const refused = await parent("made-up");
    expect(refused.status).toBe(410);
    expect(await parent(first)).toEqual(refused);
    expect(await parent("")).toEqual(refused);
    expect((await parent(second)).status).toBe(200);
    await prisma.admissionForm.update({ where: { leadId: id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await parent(second)).toEqual(refused);
    expect((await parent(second, multipart({ ...answers(), ...images() }))).status).toBe(410);
    const third = await link(id);
    await umer.put(`/sales/leads/${id}/stage`, { stage: "LOST", lostReason: "Other" });
    expect(await parent(third)).toEqual(refused);
    expect((await umer.post(`/sales/leads/${id}/admission-link`)).status).toBe(409);
    // Only a hash is stored.
    expect((await prisma.admissionForm.findUnique({ where: { leadId: id } }))?.tokenHash).not.toContain(third);
  });

  it("refuses disguised, oversized and too many files, and keeps nothing", async () => {
    const id = await newLead(umer);
    const token = await link(id);
    const name = `${unique("bad")}.png`;
    const send = (files: Record<string, File | File[] | string>) => parent(token, multipart({ ...answers(), ...images(), ...files }));
    expect((await send({ cnicFront: upload("<html>", name, "image/png") })).status).toBe(400);
    expect((await send({ photo: upload(Buffer.concat([png(), Buffer.alloc(5 * 1024 * 1024)]), name, "image/png") })).status).toBe(400);
    const many = Array.from({ length: 11 }, () => upload("%PDF-1.4", name, "application/pdf"));
    expect((await send({ certificates: many, certificateTypes: JSON.stringify(many.map(() => "OTHER")) })).status).toBe(400);
    expect(await isStored("student-documents", name)).toBe(false);
    expect((await getLead(id)).lead.admissionForm?.status).toBe("OPEN");
  });

  it("tells only the admin that a student already exists, and admits nobody then", async () => {
    const existing = (await admin.get<{ students: { cnic: string }[] }>("/students")).data.students[0];
    const id = await newLead(umer);
    const token = await link(id);
    const submitted = await parent(token, multipart({ ...answers(), cnic: existing.cnic, ...images() }));
    expect(submitted.status).toBe(201);
    expect(JSON.stringify(submitted.body)).not.toMatch(/exist/i);
    const review = await admin.get<{ answers: Record<string, string>; matches: unknown[] }>(`/sales/admissions/${id}`);
    expect(review.data.matches).toHaveLength(1);
    expect((await admin.post(`/sales/admissions/${id}/approve`, { ...review.data.answers, ...office() })).status).toBe(409);
    expect((await getLead(id)).lead).toMatchObject({ stage: "FORM_SENT", admissionForm: { status: "SUBMITTED" } });
    await admin.delete(`/sales/leads/${id}`);
  });

  it("deletes the documents with an unadmitted lead", async () => {
    const id = await newLead(umer);
    const name = `${unique("photo")}.png`;
    expect((await parent(await link(id), multipart({ ...answers(), ...images(), photo: image("p", name) }))).status).toBe(201);
    expect(await isStored("student-documents", name)).toBe(true);
    await admin.delete(`/sales/leads/${id}`);
    expect(await isStored("student-documents", name)).toBe(false);
  });
});
