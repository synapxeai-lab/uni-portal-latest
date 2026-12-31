import { beforeAll, describe, expect, it } from "vitest";

import { payError, teacherPay } from "@/features/academics/lib/teacher-pay";

import { ApiSession, type ApiSession as Session, signIn, isStored, multipart, png, unique, upload, withCnic } from "./helpers/api";

interface Teacher {
  id: number;
  email: string;
  userId: string | null;
}
interface Student {
  id: number;
  email: string;
  userId: string | null;
  currentDiploma: { code: string } | null;
}
interface Login {
  email: string;
  password: string;
}

const cnic = () => `${String(Math.floor(10000 + Math.random() * 89999))}-${String(Date.now()).slice(-7)}-${Math.floor(Math.random() * 9)}`;

describe("teacher pay rules", () => {
  it("requires a salary or rate depending on the type", () => {
    expect(payError({ type: "PERMANENT", salary: null })).toMatch(/Salary/);
    expect(payError({ type: "VISITING", ratePerCreditHour: null })).toMatch(/Rate/);
    expect(payError({ type: "VISITING", ratePerCreditHour: 100 })).toBeNull();
  });

  it("pays visiting teachers per credit hour taught", () => {
    const links = [{ course: { creditHours: 3 } }, { course: { creditHours: 4 } }];
    expect(teacherPay({ type: "VISITING", ratePerCreditHour: 1000, sectionCourses: links })).toEqual({ creditHours: 7, pay: 7000 });
    expect(teacherPay({ type: "PERMANENT", salary: 50000, sectionCourses: links }).pay).toBe(50000);
  });
});

describe("people API", () => {
  let admin: Session;

  beforeAll(async () => {
    admin = await signIn("admin");
  });

  it("creates a teacher with a login, syncs edits to it and deletes it on delete", async () => {
    const email = `${unique("teacher")}@eithm.edu.pk`;
    const created = await admin.post<{ teacher: Teacher; login: Login }>("/teachers", {
      name: "Test Teacher",
      phone: "0300-0000000",
      email,
      address: "Lahore",
      cnic: cnic(),
      qualification: "MSc",
      programme: "TOURISM",
      type: "VISITING",
      ratePerCreditHour: 5000,
      guardianName: "G",
      guardianContact: "0300",
      guardianCnic: cnic(),
    });
    expect(created.status).toBe(201);
    const { teacher, login } = created.data;
    expect(teacher.userId).toBeTruthy();
    expect(login.email).toBe(email);

    // The new login works, but the generated password must be changed before anything else.
    const session = await new ApiSession().login(email, login.password);
    const me = await session.get<{ user: { role: string; name: string }; mustChangePassword: boolean }>("/auth/session");
    expect(me.data.user.role).toBe("TEACHER");
    expect(me.data.mustChangePassword).toBe(true);
    expect((await session.get("/dashboard")).status).toBe(403);
    await session.firstLogin(email, login.password);
    expect((await session.get("/dashboard")).status).toBe(200);

    // Renaming the profile renames the login.
    await admin.put(`/teachers/${teacher.id}`, { name: "Renamed Teacher" });
    const users = await admin.get<{ users: { id: string; name: string; status: string }[] }>(
      `/admin/users?q=${encodeURIComponent(email)}`,
    );
    expect(users.data.users[0].name).toBe("Renamed Teacher");

    // Deleting the profile deletes the login too and signs it out.
    expect((await admin.delete(`/teachers/${teacher.id}`)).status).toBe(200);
    const after = await admin.get<{ users: { status: string }[] }>(`/admin/users?q=${encodeURIComponent(email)}`);
    expect(after.data.users).toHaveLength(0);
    expect((await session.get("/auth/session")).body).not.toHaveProperty("user.role", "TEACHER");
  });

  it("refuses a visiting teacher without a rate", async () => {
    const response = await admin.post("/teachers", {
      name: "No Rate",
      phone: "1",
      email: `${unique("norate")}@eithm.edu.pk`,
      address: "a",
      cnic: cnic(),
      qualification: "q",
      programme: "TOURISM",
      type: "VISITING",
      guardianName: "g",
      guardianContact: "1",
      guardianCnic: cnic(),
    });
    expect(response.status).toBe(400);
  });

  it("creates a student, links their section and shows the current diploma", async () => {
    const email = `${unique("student")}@eithm.edu.pk`;
    const created = await admin.post<{ student: Student; login: Login }>("/students", withCnic({
      name: "Test Student",
      rollNo: unique("ROLL"),
      email,
      phone: "0300",
      address: "Lahore",
      cnic: cnic(),
      dob: "2005-04-01",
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
      guardianRelationship: "Father",
      guardianEmail: "g@example.com",
    }));
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const { student } = created.data;

    const detail = await admin.get<{ student: Student & { enrolledSections: { label: string; department: { code: string } }[] } }>(
      `/students/${student.id}`,
    );
    expect(detail.data.student.currentDiploma?.code).toBe("DTM");
    // Section A of every Tourism diploma in batch 2026.
    expect(detail.data.student.enrolledSections.map((s) => s.department.code).sort()).toEqual(["DHM", "DTM"]);

    // Duplicate roll number / email is refused.
    const duplicate = await admin.post("/students", { ...created.data.student, cnic: cnic() });
    expect(duplicate.status).toBeGreaterThanOrEqual(400);

    await admin.delete(`/students/${student.id}`);
  });

  it("rejects bad input with field errors", async () => {
    const response = await admin.post<unknown>("/students", { name: "X", email: "not-an-email", cnic: "123" });
    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty("fieldErrors.email");
    expect(response.body).toHaveProperty("fieldErrors.cnic");
  });

  describe("documents", () => {
    interface Doc {
      id: string;
      type: string;
      fileName: string;
      mimeType: string;
    }
    const fields = () => ({
      name: "Document Student",
      rollNo: unique("DOC"),
      email: `${unique("doc")}@eithm.edu.pk`,
      phone: "0300",
      address: "Lahore",
      cnic: cnic(),
      dob: "2005-04-01",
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
      guardianRelationship: "Father",
      guardianEmail: "g@example.com",
    });
    const documentsOf = async (id: number) =>
      (await admin.get<{ student: { documents: Doc[] } }>(`/students/${id}`)).data.student.documents;

    it("requires both CNIC images for a new student, and adds no login without them", async () => {
      const input = fields();
      const none = await admin.post("/students", input);
      expect(none.status).toBe(400);
      expect(none.body).toHaveProperty("fieldErrors.cnicFront");
      expect(none.body).toHaveProperty("fieldErrors.cnicBack");
      const frontOnly = await admin.post("/students", multipart({ ...input, cnicFront: upload(png(), "f.png", "image/png") }));
      expect(frontOnly.body).toHaveProperty("fieldErrors.cnicBack");
      expect(frontOnly.body).not.toHaveProperty("fieldErrors.cnicFront");
      const users = await admin.get(`/admin/users?search=${encodeURIComponent(input.email)}`);
      expect(JSON.stringify(users.body)).not.toContain(input.email);
    });

    it("refuses disguised, wrong and oversized files", async () => {
      const attempt = (files: Record<string, string | File | File[]>) => admin.post("/students", withCnic({ ...fields(), ...files }));
      const html = await attempt({ photo: upload("<script>alert(1)</script>", "me.png", "image/png") });
      expect(html.status).toBe(400);
      expect(html.body).toHaveProperty("fieldErrors.photo");
      const pdfAsCnic = await attempt({ cnicFront: upload("%PDF-1.4", "cnic.pdf", "application/pdf") });
      expect(pdfAsCnic.body).toHaveProperty("fieldErrors.cnicFront");
      const big = await attempt({ photo: upload(Buffer.concat([png(), Buffer.alloc(5 * 1024 * 1024)]), "big.png", "image/png") });
      expect(big.body).toHaveProperty("fieldErrors.photo");
      const noType = await attempt({ certificates: upload("%PDF-1.4", "a.pdf", "application/pdf") });
      expect(noType.status).toBe(400);
      const badType = await attempt({
        certificates: upload("%PDF-1.4", "a.pdf", "application/pdf"),
        certificateTypes: JSON.stringify(["PHOTO"]),
      });
      expect(badType.status).toBe(400);
    });

    it("keeps, serves, replaces and deletes a student's documents, for admins only", async () => {
      const matricName = `${unique("matric")}.pdf`;
      const photoName = `${unique("photo")}.png`;
      const created = await admin.post<{ student: Student; login: Login }>(
        "/students",
        withCnic({
          ...fields(),
          certificates: [upload("%PDF-1.4 matric", matricName, "application/pdf"), upload(png("dom"), "ڈومیسائل.png", "image/png")],
          certificateTypes: JSON.stringify(["MATRIC", "DOMICILE"]),
        }),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const { student, login } = created.data;
      const path = (d: Doc) => `/students/${student.id}/documents/${d.id}`;
      const before = await documentsOf(student.id);
      expect(before.map((d) => d.type).sort()).toEqual(["CNIC_BACK", "CNIC_FRONT", "DOMICILE", "MATRIC"]);
      expect(JSON.stringify(before)).not.toContain("storageKey");
      const front = before.find((d) => d.type === "CNIC_FRONT")!;
      const back = before.find((d) => d.type === "CNIC_BACK")!;
      const matric = before.find((d) => d.type === "MATRIC")!;
      expect(before.find((d) => d.type === "DOMICILE")!.fileName).toBe("ڈومیسائل.png");

      const served = await admin.file(path(front));
      expect(served.status).toBe(200);
      expect(served.bytes.equals(png("front"))).toBe(true);
      expect(served.headers.get("content-type")).toBe("image/png");
      expect(served.headers.get("cache-control")).toContain("no-store");
      expect((await admin.file(path(before.find((d) => d.type === "DOMICILE")!))).status).toBe(200);

      // Nobody else can open them: not a teacher, not the student themselves.
      const teacher = await signIn("teacher");
      expect((await teacher.file(path(front))).status).toBe(403);
      const self = await new ApiSession().firstLogin(login.email, login.password);
      expect((await self.file(path(front))).status).toBe(403);
      // Nor through another student's record.
      const other = (await admin.get<{ students: Student[] }>("/students")).data.students.find((s) => s.id !== student.id)!;
      expect((await admin.file(`/students/${other.id}/documents/${front.id}`)).status).toBe(404);

      // A CNIC image can be replaced, not removed; certificates can be removed.
      const remove = (ids: string[]) => ({ removeDocumentIds: JSON.stringify(ids) });
      expect((await admin.put(`/students/${student.id}`, multipart(remove([back.id])))).status).toBe(400);
      const updated = await admin.put(
        `/students/${student.id}`,
        multipart({ ...remove([matric.id]), cnicFront: upload(png("new front"), "new.png", "image/png"), photo: upload(png("me"), photoName, "image/png") }),
      );
      expect(updated.status, JSON.stringify(updated.body)).toBe(200);
      const after = await documentsOf(student.id);
      expect(after.map((d) => d.type).sort()).toEqual(["CNIC_BACK", "CNIC_FRONT", "DOMICILE", "PHOTO"]);
      expect((await admin.file(path(after.find((d) => d.type === "CNIC_FRONT")!))).bytes.equals(png("new front"))).toBe(true);
      expect((await admin.file(path(front))).status).toBe(404);
      expect((await admin.file(path(matric))).status).toBe(404);

      // A text-only edit leaves them alone.
      expect((await admin.put(`/students/${student.id}`, { phone: "0311" })).status).toBe(200);
      expect(await documentsOf(student.id)).toHaveLength(4);

      // The bytes go too: replaced and removed files now, the rest with the student.
      expect(await isStored("student-documents", matricName)).toBe(false);
      expect(await isStored("student-documents", photoName)).toBe(true);
      expect((await admin.delete(`/students/${student.id}`)).status).toBe(200);
      expect((await admin.file(path(back))).status).toBe(404);
      expect(await isStored("student-documents", photoName)).toBe(false);
    });

    it("still edits a student added before documents existed", async () => {
      const seeded = (await admin.get<{ students: (Student & { phone: string })[] }>("/students")).data.students.find(
        (s) => s.email === "ali.raza@eithm.edu.pk",
      )!;
      expect((await admin.put(`/students/${seeded.id}`, multipart({ phone: seeded.phone }))).status).toBe(200);
    });
  });

  it("keeps people records admin-only", async () => {
    const teacher = await signIn("teacher");
    expect((await teacher.get("/students")).status).toBe(403);
    expect((await teacher.get("/teachers")).status).toBe(403);
  });
});
