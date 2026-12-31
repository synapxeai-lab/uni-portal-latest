import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/prisma";

import { ApiSession, bankPayment, isStored, multipart, png, signIn, unique, upload, withCnic } from "./helpers/api";

interface Payment {
  id: string;
  amount: number;
  method: string;
  reference: string | null;
  status: string;
  rejectReason: string | null;
  decidedByName?: string;
  decidedAt: string | null;
  usedBefore: { student: { name: string } }[];
}
interface Challan {
  id: number;
  amount: number;
  due: number;
  status: string;
  payments: Payment[];
}


const cnic = () => `${10000 + Math.floor(Math.random() * 89999)}-${String(Date.now()).slice(-7)}-${Math.floor(Math.random() * 9)}`;

describe("fee challans", () => {
  let admin: ApiSession;
  let student: ApiSession;
  let studentId: number;
  let courseId: number;
  let extraFeeId: number | undefined;

  beforeAll(async () => {
    admin = await signIn("admin");
    const created = await admin.post<{ student: { id: number }; login: { email: string; password: string } }>("/students", withCnic({
      name: "Fee Tester",
      rollNo: unique("FEE"),
      email: `${unique("fee")}@eithm.edu.pk`,
      phone: "0300",
      address: "Lahore",
      cnic: cnic(),
      dob: "2005-01-01",
      gender: "FEMALE",
      lastQualification: "FSc",
      passingYear: 2024,
      grade: "A",
      university: "BISE",
      programme: "TOURISM",
      batch: "2026",
      section: "A",
      guardianName: "G",
      guardianContact: "0300",
      guardianCnic: cnic(),
      guardianRelationship: "Mother",
      guardianEmail: "g@example.com",
    }));
    studentId = created.data.student.id;
    student = await new ApiSession().firstLogin(created.data.login.email, created.data.login.password);
    const page = await student.get<{ courses: { id: number; code: string; defaultSectionId: number }[] }>("/my/registration");
    const course = page.data.courses.find((c) => c.code === "DTM-TDW")!;
    courseId = course.id;
    await student.post("/my/registration", { courseId, sectionId: course.defaultSectionId });
  });

  afterAll(async () => {
    if (extraFeeId) await admin.delete(`/courses/${courseId}/fees/${extraFeeId}`);
    await admin.delete(`/students/${studentId}`);
  });

  const myChallan = async () => (await student.get<{ challans: Challan[] }>("/my/challans")).data.challans[0];

  const forAdmin = async () => (await admin.get<{ challans: Challan[] }>(`/challans?studentId=${studentId}`)).data.challans[0];
  const latestNotification = async () => {
    const { userId } = await prisma.student.findUniqueOrThrow({ where: { id: studentId } });
    return prisma.notification.findFirst({ where: { recipientId: userId!, type: "FEE_UPDATE" }, orderBy: { createdAt: "desc" } });
  };
  const receiptName = `${unique("slip")}.png`;
  const reference = unique("HBL");

  it("bills the registered course and checks what the student sends", async () => {
    const challan = await myChallan();
    expect(challan).toMatchObject({ amount: 18000, due: 18000, status: "UNPAID" }); // DTM-TDW fee, no discount for a single course
    const pay = (body: unknown) => student.post(`/my/challans/${challan.id}/pay`, body);
    const refused = async (body: unknown, field: string) => {
      const response = await pay(body);
      expect(response.status).toBe(400);
      expect(response.body).toHaveProperty(`fieldErrors.${field}`);
    };
    await refused(multipart({ amount: 18000, reference }), "receipt");
    await refused(bankPayment(18000, { receipt: upload("<script>", "slip.png", "image/png") }), "receipt");
    await refused(bankPayment(18000, { receipt: upload(Buffer.concat([png(), Buffer.alloc(5 * 1024 * 1024)]), "big.png", "image/png") }), "receipt");
    await refused(bankPayment(18000, { reference: "- 1 -" }), "reference");
    expect((await pay(bankPayment(100))).status).toBe(409);
    const stranger = await signIn("student");
    expect((await stranger.post(`/my/challans/${challan.id}/pay`, bankPayment(18000))).status).toBe(404);
    expect((await myChallan()).payments).toEqual([]);
  });

  it("takes one payment at a time, with a receipt only its student and admins can open", async () => {
    const { id } = await myChallan();
    const send = () =>
      student.post(`/my/challans/${id}/pay`, bankPayment(18000, { reference, receipt: upload(png("slip"), receiptName, "image/png") }));
    const statuses = (await Promise.all([send(), send()])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 400]);
    // Each admin is told once, with a link to the payment.
    const told = await prisma.notification.findMany({ where: { link: `/admin/students/${studentId}?tab=fees` }, include: { recipient: { select: { role: true } } } });
    expect(told).toHaveLength(await prisma.user.count({ where: { role: "ADMIN", status: "ACTIVE" } }));
    expect(told[0]).toMatchObject({ title: "Fee payment awaiting approval", type: "FEE_UPDATE", message: expect.stringContaining("Fee Tester"), recipient: { role: "ADMIN" } });
    const challan = await myChallan();
    expect(challan).toMatchObject({ status: "PENDING_APPROVAL", payments: [{ status: "PENDING", method: "BANK", reference }] });
    expect(JSON.stringify(challan)).not.toContain("storageKey");
    expect((await admin.post(`/challans/${id}/cash`, { amount: 18000, paidOn: "2026-01-05" })).status).toBe(400);

    const paymentId = challan.payments[0].id;
    expect((await student.file(`/my/payments/${paymentId}/receipt`)).bytes).toEqual(png("slip"));
    const shown = await admin.file(`/payments/${paymentId}/receipt`);
    expect(shown.status).toBe(200);
    expect(shown.headers.get("content-type")).toBe("image/png");
    const [other, teacher] = await Promise.all([signIn("student"), signIn("teacher")]);
    expect((await other.file(`/my/payments/${paymentId}/receipt`)).status).toBe(404);
    expect((await student.file(`/payments/${paymentId}/receipt`)).status).toBe(403);
    expect((await student.put(`/payments/${paymentId}/approve`)).status).toBe(403);
    expect((await teacher.file(`/payments/${paymentId}/receipt`)).status).toBe(403);
  });

  it("rejects with a reason the student sees, and lets them pay again", async () => {
    const { id, payments } = await forAdmin();
    expect((await admin.put(`/payments/${payments[0].id}/reject`, { reason: " " })).body).toHaveProperty("fieldErrors.reason");
    expect((await admin.put(`/payments/${payments[0].id}/reject`, { reason: "The photo is unreadable" })).status).toBe(200);
    expect((await admin.put(`/payments/${payments[0].id}/approve`)).status).toBe(400);
    const challan = await myChallan();
    expect(challan).toMatchObject({ status: "UNPAID", due: 18000, payments: [{ status: "REJECTED", rejectReason: "The photo is unreadable" }] });
    expect(challan.payments[0]).not.toHaveProperty("decidedByName");
    expect(await latestNotification()).toMatchObject({ title: "Fee payment rejected", link: "/fee-challan", message: expect.stringContaining("The photo is unreadable") });
    // The same transaction number again, now with a clear photo: not a reuse.
    expect((await student.post(`/my/challans/${id}/pay`, bankPayment(18000, { reference }))).status).toBe(200);
    expect((await forAdmin()).payments[0]).toMatchObject({ status: "PENDING", usedBefore: [] });
  });

  it("warns when another student used the transaction number, however it's typed", async () => {
    const other = await prisma.student.findFirstOrThrow({ where: { email: "ali.raza@eithm.edu.pk" } });
    const challan = await prisma.challan.findFirstOrThrow({ where: { studentId: other.id } });
    const used = await prisma.payment.create({
      data: { challanId: challan.id, amount: 1, method: "BANK", reference, referenceKey: reference.replace("-", "").toUpperCase(), paidOn: new Date("2026-01-05"), status: "REJECTED" },
    });
    // Any change to fees refreshes the admin's list.
    await admin.post("/challans/recalculate");
    expect((await forAdmin()).payments[0].usedBefore).toMatchObject([{ student: { name: other.name } }]);
    await prisma.payment.delete({ where: { id: used.id } });
  });

  it("approves once, however many admins press it, and records who and when", async () => {
    const { payments } = await forAdmin();
    const approve = () => admin.put(`/payments/${payments[0].id}/approve`);
    const decisions = await Promise.all([approve(), approve()]);
    expect(decisions.map((d) => d.status).sort()).toEqual([200, 400]);
    expect((await admin.put(`/payments/${payments[0].id}/reject`, { reason: "Too late" })).status).toBe(400);
    const challan = await forAdmin();
    expect(challan).toMatchObject({ status: "PAID", due: 0, payments: [{ status: "APPROVED", decidedByName: expect.any(String), decidedAt: expect.any(String) }, { status: "REJECTED" }] });
    expect((await myChallan()).status).toBe("PAID");
    expect((await latestNotification())!.title).toBe("Fee payment approved");
    expect((await student.post(`/my/challans/${challan.id}/pay`, bankPayment(18000))).status).toBe(400);
  });

  it("re-opens a paid challan for the difference when the course fee goes up", async () => {
    const added = await admin.post<{ course: { extraFees: { id: number; name: string }[] } }>(`/courses/${courseId}/fees`, {
      name: unique("Excursion"),
      amount: 2000,
    });
    extraFeeId = added.data.course.extraFees.at(-1)!.id;
    const challan = await myChallan();
    expect(challan).toMatchObject({ amount: 20000, due: 2000, status: "UNPAID" });
    const summary = await student.get<{ fees: { due: number } }>("/university/summary");
    expect(summary.data.fees.due).toBe(2000);
  });

  it("needs only the receipt from the student", async () => {
    const { id, due } = await myChallan();
    expect((await student.post(`/my/challans/${id}/pay`, bankPayment(due, { reference: "" }))).status).toBe(200);
    const [payment] = (await forAdmin()).payments;
    expect(payment).toMatchObject({ status: "PENDING", reference: null, paidOn: null, usedBefore: [] });
    expect((await admin.put(`/payments/${payment.id}/reject`, { reason: "Not received yet" })).status).toBe(200);
  });

  it("lets an admin record cash, in full and once", async () => {
    const { id } = await myChallan();
    const cash = (session: ApiSession, body: object) => session.post(`/challans/${id}/cash`, { amount: 2000, paidOn: "2026-01-06", ...body });
    expect((await cash(student, {})).status).toBe(403);
    expect((await cash(admin, { amount: 20000 })).status).toBe(409);
    expect((await cash(admin, { paidOn: "2099-01-01" })).status).toBe(400);
    const statuses = (await Promise.all([cash(admin, { reference: "R-12" }), cash(admin, { reference: "R-12" })])).map((r) => r.status);
    expect(statuses.sort()).toEqual([200, 400]);
    const challan = await forAdmin();
    expect(challan).toMatchObject({ status: "PAID", due: 0 });
    expect(challan.payments[0]).toMatchObject({ method: "CASH", reference: "R-12", amount: 2000, decidedByName: expect.any(String) });
    expect((await latestNotification())!.message).toContain("Rs. 2,000");
  });

  it("shows students the account set in Settings", async () => {
    const settings = (await admin.get<Record<string, unknown>>("/admin/settings")).data;
    // As the form sends them: ticked boxes only.
    const form = Object.fromEntries(Object.entries(settings).flatMap(([k, v]) => (v === false ? [] : [[k, v === true ? "on" : v]])));
    const account = async () => (await student.get<{ account: object }>("/my/challans")).data.account;
    const mine = { paymentBankName: "Test Bank", paymentAccountTitle: "EITHM", paymentAccountNumber: "PK36 TEST 0001" };
    expect((await admin.put("/admin/settings", { ...form, ...mine })).status).toBe(200);
    expect(await account()).toEqual({ bankName: "Test Bank", title: "EITHM", number: "PK36 TEST 0001" });
    expect((await admin.put("/admin/settings", { ...form, paymentAccountNumber: "<b>" })).status).toBe(400);
    expect((await admin.put("/admin/settings", form)).status).toBe(200);
    expect(await account()).toEqual({ bankName: settings.paymentBankName, title: settings.paymentAccountTitle, number: settings.paymentAccountNumber });
  });

  it("deletes the receipts with the student", async () => {
    expect(await isStored("payment-receipts", receiptName)).toBe(true);
    await admin.delete(`/students/${studentId}`);
    expect(await isStored("payment-receipts", receiptName)).toBe(false);
  });

  it("shows admins teachers' pay and keeps fees admin/student scoped", async () => {
    const pay = await admin.get<{ teachers: { email: string; type: string; pay: number; creditHours: number }[] }>("/teachers-pay");
    const visiting = pay.data.teachers.find((t) => t.email === "bilal.ahmed@eithm.edu.pk")!;
    expect(visiting.type).toBe("VISITING");
    expect(visiting.pay).toBe(visiting.creditHours * 6500);
    const teacher = await signIn("teacher");
    expect((await teacher.get("/challans")).status).toBe(403);
    expect((await teacher.get("/my/challans")).status).toBe(403);
  });
});
