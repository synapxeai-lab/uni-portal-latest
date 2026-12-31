import { type KeyboardEvent, type ReactNode, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { CircleCheck, Clock, FolderOpen, Mail, Pencil, Phone, Wallet } from "lucide-react";

import { periodLabel } from "@portal/shared/academics/terms";

import { QueryView } from "@/app/route-states";
import {
  BackLink,
  BlockHeading,
  ClassicButton,
  NavLink,
  TableEmpty,
} from "@/components/classic/classic";
import { PageContainer } from "@/components/page/page-container";
import { ListSkeleton } from "@/components/states/skeletons";
import Link from "@/components/ui/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  useProgrammeLookup,
  useUniversityQuery,
} from "@/features/academics/api";
import { ClassicStudentModal } from "@/features/academics/components/classic-student-modal";
import type { StudentDocument, StudentRecord } from "@/features/academics/components/people-dialogs";
import { documentUrl } from "@/features/academics/components/student-document-fields";
import { AdminChallanActions, type AdminPayment, PaymentHistory } from "@/features/academics/components/payments";
import { ordinal, TableCard } from "@/features/academics/components/ui";
import { cn } from "@/lib/utils";

/**
 * One student's record (admin): who they are stays in a panel at the side,
 * and the rest is in tabs. Overview opens first, with what needs attention
 * (unpaid fees, missing CNIC images) above the current courses.
 */

interface Term {
  semester: string;
  year: number;
  semesterNumber: number | null;
  diploma: { name: string; code: string } | null;
  courses: {
    enrollmentId: number;
    id: number;
    code: string;
    name: string;
    creditHours: number;
    section: { id: number; label: string };
    teacher: { name: string; email: string } | null;
    grade: string | null;
  }[];
}

interface StudentDetail {
  student: StudentRecord;
  /** Newest term first. */
  groups: Term[];
}

interface Challan {
  id: number;
  amount: number;
  due: number;
  payments: AdminPayment[];
  status: "UNPAID" | "PENDING_APPROVAL" | "PAID";
  semester: number | null;
  registration: { semester: string; year: number };
  diploma: { name: string } | null;
}

const GENDER_LABELS: Record<string, string> = { MALE: "Male", FEMALE: "Female", OTHER: "Other" };
// Date of birth is stored as UTC midnight: format in UTC so it never shows the day before.
const formatDob = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatPKR = (n: number) => `Rs. ${(Number(n) || 0).toLocaleString("en-PK")}`;
const calendarLabel = (c: Challan) => periodLabel(c.registration);
const challanLabel = (c: Challan) =>
  c.semester && c.semester >= 1 && c.semester <= 8 ? `${ordinal(c.semester)} Semester — ${calendarLabel(c)}` : calendarLabel(c);
const muted = "whitespace-nowrap text-[0.8rem] text-muted-foreground";

/** Where a tab is too narrow for a table, each row becomes a small block, so nothing (a fee's status, a grade) is off to the side. */
const STACKED = cn(
  "@max-[560px]:[&_thead]:hidden @max-[560px]:[&_tr]:flex @max-[560px]:[&_tr]:flex-wrap @max-[560px]:[&_tr]:items-center",
  "@max-[560px]:[&_tr]:gap-x-5 @max-[560px]:[&_tr]:gap-y-2 @max-[560px]:[&_tr]:px-4 @max-[560px]:[&_tr]:py-3",
  "@max-[560px]:[&_td]:p-0 @max-[560px]:[&_td:first-child]:basis-full @max-[560px]:[&_td:empty]:hidden",
);

const CHALLAN_STATUS: Record<Challan["status"], { label: string; className: string }> = {
  UNPAID: { label: "Unpaid", className: "border-[#fecaca] bg-[#fef2f2] text-[#b91c1c] dark:border-destructive-border dark:bg-destructive-soft dark:text-destructive" },
  PENDING_APPROVAL: { label: "Awaiting Approval", className: "border-[#fde68a] bg-[#fefce8] text-[#a16207] dark:border-warning-border dark:bg-warning-soft dark:text-warning" },
  PAID: { label: "Paid", className: "border-[#bbf7d0] bg-[#dcfce7] text-[#166534] dark:border-success-border dark:bg-success-soft dark:text-success" },
};

const useStudentChallans = (studentId: number) => useUniversityQuery<{ challans: Challan[] }>(`/challans?studentId=${studentId}`);
const sumOf = (challans: Challan[], status: Challan["status"]) =>
  challans.filter((c) => c.status === status).reduce((sum, c) => sum + (status === "PAID" ? c.amount : c.due), 0);

/** The Fees tab: one row per semester's challan, with its payments, paid/outstanding totals and what to do next. */
function StudentFees({ studentId, studentName }: { studentId: number; studentName: string }) {
  const query = useStudentChallans(studentId);
  const challans = query.data?.challans ?? [];
  const total = challans.reduce((sum, c) => sum + c.amount, 0);
  const paid = total - challans.reduce((sum, c) => sum + c.due, 0);

  return (
    <>
      <BlockHeading
        className="mb-[0.9rem]"
        meta={
          challans.length > 0 ? (
            <>
              {" "}
              · Paid {formatPKR(paid)} of {formatPKR(total)}
              {total - paid > 0 ? (
                <>
                  {" "}
                  · <span className="text-[#b91c1c] dark:text-destructive">{formatPKR(total - paid)} outstanding</span>
                </>
              ) : null}
            </>
          ) : null
        }
      >
        Fees
      </BlockHeading>
      <QueryView query={query} loading={<ListSkeleton rows={3} />}>
        {() =>
          challans.length === 0 ? (
            <TableEmpty icon={Wallet}>No fee challans yet. One is made when the student registers for courses.</TableEmpty>
          ) : (
            <TableCard className={STACKED}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Semester</TableHead>
                    <TableHead>Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead aria-label="Actions" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {challans.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="whitespace-normal">
                        <div className="font-semibold text-foreground">{challanLabel(c)}</div>
                        {c.diploma ? <div className="text-[0.8rem] text-muted-foreground">{c.diploma.name}</div> : null}
                        <PaymentHistory payments={c.payments} />
                      </TableCell>
                      <TableCell>
                        <div className="font-semibold">{formatPKR(c.amount)}</div>
                        {c.due > 0 && c.due < c.amount ? <div className={muted}>{formatPKR(c.due)} due</div> : null}
                      </TableCell>
                      <TableCell>
                        <span
                          className={cn(
                            "inline-block whitespace-nowrap rounded-[20px] border px-[0.6rem] py-[0.2rem] text-[0.68rem] font-bold tracking-[0.03em]",
                            CHALLAN_STATUS[c.status].className,
                          )}
                        >
                          {c.status === "PAID" ? <CircleCheck className="mr-1 inline size-3 align-[-2px]" aria-hidden /> : null}
                          {c.status === "PENDING_APPROVAL" ? <Clock className="mr-1 inline size-3 align-[-2px]" aria-hidden /> : null}
                          {CHALLAN_STATUS[c.status].label}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <AdminChallanActions challan={c} studentName={studentName} period={challanLabel(c)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableCard>
          )
        }
      </QueryView>
    </>
  );
}

/** One term's registered courses. */
function TermCourses({ term, dept }: { term: Term; dept: StudentRecord["currentDiploma"] }) {
  const credits = term.courses.reduce((sum, c) => sum + c.creditHours, 0);
  return (
    <div className="mb-6">
      <BlockHeading
        meta={
          <>
            {term.semesterNumber && term.semesterNumber >= 1 ? <> · {ordinal(term.semesterNumber)} Semester</> : null}
            {term.diploma ? <> · {term.diploma.name}</> : null} · {term.courses.length} course{term.courses.length === 1 ? "" : "s"} · {credits} CR
          </>
        }
      >
        {periodLabel(term)}
      </BlockHeading>
      <TableCard className={STACKED}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Course</TableHead>
              <TableHead>Teacher</TableHead>
              <TableHead>Credits</TableHead>
              <TableHead>Grade</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {term.courses.map((c) => (
              <TableRow key={c.enrollmentId} className="[&>td]:whitespace-normal">
                <TableCell className="min-w-[210px]">
                  <NavLink href={`/admin/courses/${c.id}`} className="font-semibold text-foreground">
                    {c.name}
                  </NavLink>
                  <div className="mt-[0.35rem] flex flex-wrap items-center gap-x-[0.9rem] gap-y-1 text-[0.8rem] text-muted-foreground">
                    <span
                      className="rounded-md px-[0.45rem] py-[0.15rem] text-[0.7rem] font-bold tracking-[0.03em]"
                      style={{ color: dept?.color, background: dept?.bg }}
                    >
                      {c.code}
                    </span>
                    <NavLink href={`/admin/sections/${c.section.id}`}>Section {c.section.label}</NavLink>
                  </div>
                </TableCell>
                <TableCell>
                  {c.teacher ? (
                    <>
                      <div>{c.teacher.name}</div>
                      <div className={muted}>{c.teacher.email}</div>
                    </>
                  ) : (
                    <span className={muted}>Not assigned</span>
                  )}
                </TableCell>
                <TableCell className="!whitespace-nowrap">{c.creditHours} CR</TableCell>
                <TableCell className="!whitespace-nowrap">
                  <span className="hidden text-muted-foreground @max-[560px]:inline">Grade </span>
                  {c.grade ? <strong>{c.grade}</strong> : <span className={muted}>—</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableCard>
    </div>
  );
}

const NO_COURSES = <TableEmpty>This student hasn&apos;t registered for any courses yet.</TableEmpty>;

/** One line of the Overview status list: a fact, what it means and where to act on it. */
function StatusRow({ tone, title, detail, action }: { tone?: "bad" | "warning" | "good"; title: string; detail: string; action: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
      <div className="min-w-0 flex-1 basis-[200px]">
        <p
          className={cn(
            "font-heading font-extrabold leading-snug",
            tone ? "text-[1.35rem]" : "text-[1rem]",
            tone === "bad" ? "text-destructive" : tone === "warning" ? "text-warning" : tone === "good" ? "text-success" : "text-foreground",
          )}
        >
          {title}
        </p>
        <p className="text-[0.82rem] text-muted-foreground">{detail}</p>
      </div>
      {action}
    </li>
  );
}

function Overview({ student, latest, onTab }: { student: StudentRecord; latest: Term | undefined; onTab: (tab: Tab) => void }) {
  const query = useStudentChallans(student.id);
  const documents = student.documents ?? [];
  const missing = (["CNIC_FRONT", "CNIC_BACK"] as const).filter((type) => !documents.some((d) => d.type === type));
  const cnic =
    missing.length === 0 ? "CNIC complete" : missing.length === 2 ? "CNIC images are missing" : `CNIC ${missing[0] === "CNIC_FRONT" ? "front" : "back"} image is missing`;

  return (
    <>
      <QueryView query={query} loading={<ListSkeleton rows={2} />}>
        {({ challans }) => {
          const unpaid = challans.filter((c) => c.status === "UNPAID");
          const pending = challans.filter((c) => c.status === "PENDING_APPROVAL");
          const terms = (list: Challan[]) => list.map(challanLabel).join(", ");
          const urgent = unpaid.length + pending.length + missing.length > 0;
          const viewFees = (primary: boolean) => (
            <ClassicButton variant={primary ? "primary" : "outline"} className="px-4 py-[0.6rem] text-sm" onClick={() => onTab("fees")}>
              View Fees
            </ClassicButton>
          );
          return (
            <section className="mb-7">
              <BlockHeading>{urgent ? "Needs Attention" : "Status"}</BlockHeading>
              <ul className="divide-y divide-border rounded-[10px] border border-border bg-card">
                {unpaid.length ? (
                  <StatusRow tone="bad" title={`${formatPKR(sumOf(challans, "UNPAID"))} unpaid`} detail={terms(unpaid)} action={viewFees(true)} />
                ) : null}
                {pending.length ? (
                  <StatusRow
                    tone="warning"
                    title={`${formatPKR(sumOf(challans, "PENDING_APPROVAL"))} awaiting approval`}
                    detail={terms(pending)}
                    action={viewFees(!unpaid.length)}
                  />
                ) : null}
                {!unpaid.length && !pending.length ? (
                  challans.length ? (
                    <StatusRow tone="good" title="Fees paid" detail={`${formatPKR(sumOf(challans, "PAID"))} in total`} action={viewFees(false)} />
                  ) : (
                    <StatusRow title="No fees yet" detail="A challan is created when the student registers for courses." action={null} />
                  )
                ) : null}
                <StatusRow
                  title={cnic}
                  detail={`${documents.length} document${documents.length === 1 ? "" : "s"} uploaded`}
                  action={<DocumentsLink studentId={student.id}>View Student&apos;s Documents</DocumentsLink>}
                />
              </ul>
            </section>
          );
        }}
      </QueryView>
      {latest ? <TermCourses term={latest} dept={student.currentDiploma} /> : NO_COURSES}
    </>
  );
}

function DocumentsLink({ studentId, className, children }: { studentId: number; className?: string; children: ReactNode }) {
  return (
    <Link
      href={`/admin/students/${studentId}/documents`}
      className={cn(
        "inline-flex items-center justify-center gap-[0.45rem] rounded-md border border-border-strong bg-card px-4 py-[0.6rem] text-sm font-semibold text-mid-foreground transition-colors hover:border-gold hover:bg-gold-soft hover:text-primary",
        className,
      )}
    >
      <FolderOpen className="size-[14px] shrink-0" aria-hidden /> {children}
    </Link>
  );
}

/** An address too long for its line breaks before the @, not in the middle of a word. */
function Email({ address }: { address: string }) {
  const at = address.lastIndexOf("@");
  return (
    <>
      {address.slice(0, at)}
      <wbr />
      {address.slice(at)}
    </>
  );
}

/** Reference details: muted labels with plain values, so they stay quieter than the rest of the page. */
function RecordBlock({ title, rows }: { title: string; rows: [label: string, value: ReactNode][] }) {
  return (
    <section>
      <h3 className="mb-2 font-heading text-[0.98rem] font-bold text-foreground">{title}</h3>
      <dl className="divide-y divide-border">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[minmax(0,9fr)_minmax(0,16fr)] gap-2 py-2 text-[0.87rem]">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-foreground [overflow-wrap:anywhere]">{value === null || value === undefined || value === "" ? "—" : value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PersonalDetails({ student }: { student: StudentRecord }) {
  const programme = useProgrammeLookup()(student.programme);
  const dept = student.currentDiploma;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,250px),1fr))] gap-x-8 gap-y-8 rounded-[10px] border border-border bg-card p-5">
      <RecordBlock
        title="Personal"
        rows={[
          ["Full Name", student.name],
          ["CNIC", student.cnic],
          ["Date of Birth", student.dob && formatDob(student.dob)],
          ["Gender", student.gender && GENDER_LABELS[student.gender]],
        ]}
      />
      <RecordBlock
        title="Contact"
        rows={[
          ["Phone", student.phone],
          ["Email", <Email key="email" address={student.email} />],
          ["Address", student.address],
        ]}
      />
      <RecordBlock
        title="Guardian"
        rows={[
          ["Name", student.guardianName],
          ["Relationship", student.guardianRelationship],
          ["Phone", student.guardianContact],
          ["Email", student.guardianEmail && <Email key="email" address={student.guardianEmail} />],
          ["CNIC", student.guardianCnic],
        ]}
      />
      <RecordBlock
        title="Academic"
        rows={[
          ["Roll No", student.rollNo],
          ["Programme", programme?.label],
          ["Program", dept && `${dept.name} (${dept.code})`],
          ...(student.ownBatch ? [] : [["Semester", dept && ordinal(dept.semester)] as [string, ReactNode]]),
          ["Batch", student.batch],
          ["Section", student.section],
        ]}
      />
      <RecordBlock
        title="Previous Education"
        rows={[
          ["Qualification", student.lastQualification],
          ["Board", student.university],
          ["Passing Year", student.passingYear],
          ["Grade", student.grade],
        ]}
      />
    </div>
  );
}

const contactLink =
  "inline-flex min-h-9 max-w-full items-center gap-2 rounded-md text-[0.87rem] text-foreground underline-offset-4 hover:underline [overflow-wrap:anywhere] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Who the student is and how to reach them: beside the tabs, or above them when there's no room. */
function IdentityPanel({ student, onEdit }: { student: StudentRecord; onEdit: () => void }) {
  const dept = student.currentDiploma;
  const photo = student.documents?.find((d: StudentDocument) => d.type === "PHOTO");
  const initials = student.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const tile = "size-[72px] shrink-0 rounded-[10px] @min-[820px]:size-24";
  return (
    <section
      aria-label="Student"
      className="rounded-[10px] border border-border bg-card p-5 shadow-[0_1px_2px_rgba(23,31,50,.05)] @min-[820px]:sticky @min-[820px]:top-[100px]"
    >
      <div className="flex gap-4 @min-[820px]:flex-col @min-[820px]:gap-3">
        {photo ? (
          <img src={documentUrl(student.id, photo.id)} alt={`Photo of ${student.name}`} className={cn(tile, "border border-border object-cover")} />
        ) : (
          <div
            className={cn(tile, "flex items-center justify-center bg-muted font-heading text-[1.4rem] font-extrabold")}
            style={{ background: dept?.bg, color: dept?.color }}
            aria-hidden
          >
            {initials}
          </div>
        )}
        <div className="min-w-0">
          <h1 className="font-heading text-[1.5rem] font-extrabold leading-tight text-foreground [overflow-wrap:anywhere]">{student.name}</h1>
          <p className="text-[0.82rem] text-muted-foreground">{student.rollNo}</p>
          {dept ? (
            <p className="mt-2 text-[0.92rem] font-semibold">
              <NavLink href={`/admin/diplomas/${dept.id}`} className="text-foreground">
                {dept.name}
              </NavLink>
            </p>
          ) : null}
          <p className="text-[0.82rem] text-muted-foreground [&>span]:whitespace-nowrap">
            {dept && !student.ownBatch ? (
              <>
                <span>{ordinal(dept.semester)} Semester</span> ·{" "}
              </>
            ) : null}
            <span>Batch {student.batch}</span> · <span>Section {student.section}</span>
          </p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <ClassicButton variant="outline" onClick={onEdit} className="flex-auto px-2">
          <Pencil className="size-[14px]" /> Edit
        </ClassicButton>
        <DocumentsLink studentId={student.id} className="flex-auto px-2">
          Documents
        </DocumentsLink>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-6 border-t border-border pt-3 @min-[820px]:flex-col">
        <a href={`tel:${student.phone.replace(/[^\d+]/g, "")}`} className={contactLink}>
          <Phone className="size-[14px] shrink-0 text-muted-foreground" aria-hidden /> {student.phone}
        </a>
        <a href={`mailto:${student.email}`} className={contactLink}>
          <Mail className="size-[14px] shrink-0 text-muted-foreground" aria-hidden /> {student.email}
        </a>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 border-t border-border pt-3 @min-[820px]:flex-col @min-[820px]:items-start">
        <p className="text-[0.87rem] font-medium text-foreground">
          <span className="block text-[0.75rem] font-normal text-muted-foreground">Guardian{student.guardianRelationship ? ` · ${student.guardianRelationship}` : ""}</span>
          {student.guardianName}
        </p>
        <a href={`tel:${student.guardianContact.replace(/[^\d+]/g, "")}`} className={contactLink}>
          <Phone className="size-[14px] shrink-0 text-muted-foreground" aria-hidden /> {student.guardianContact}
        </a>
      </div>
    </section>
  );
}

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "courses", label: "Courses" },
  { key: "fees", label: "Fees" },
  { key: "details", label: "Personal Details" },
] as const;
type Tab = (typeof TABS)[number]["key"];

/** The open tab is in the address (?tab=fees), so Back, reload and a shared link keep it. */
function useTab(): [Tab, (tab: Tab) => void] {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get("tab"))?.key ?? "overview";
  // Replaced, not pushed: "Back to Students" shouldn't step through the tabs first.
  return [tab, (next) => setParams(next === "overview" ? {} : { tab: next }, { replace: true, preventScrollReset: true })];
}

function TabBar({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  function onKeyDown(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = TABS[(TABS.findIndex((t) => t.key === tab) + step + TABS.length) % TABS.length];
    onTab(next.key);
    document.getElementById(`student-tab-${next.key}`)?.focus();
  }
  return (
    <div role="tablist" aria-label="Student record" onKeyDown={onKeyDown} className="mb-6 flex overflow-x-auto border-b border-border">
      {TABS.map((t) => (
        <button
          key={t.key}
          id={`student-tab-${t.key}`}
          type="button"
          role="tab"
          aria-selected={t.key === tab}
          aria-controls="student-tab-panel"
          tabIndex={t.key === tab ? 0 : -1}
          onClick={() => onTab(t.key)}
          className={cn(
            "min-h-11 whitespace-nowrap border-b-[3px] px-[0.7rem] text-[0.88rem] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring @min-[480px]:px-4",
            t.key === tab ? "border-gold font-bold text-foreground" : "border-transparent font-medium text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function StudentPage() {
  const id = Number(useParams().id);
  const query = useUniversityQuery<StudentDetail>(`/students/${id}`);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useTab();

  return (
    <PageContainer className="gap-0">
      <BackLink fallback="/admin/students">Back to Students</BackLink>
      <div className="@container mt-4">
        <QueryView query={query} loading={<ListSkeleton rows={6} />}>
          {({ student, groups: terms }) => (
            <div className="grid items-start gap-6 @min-[820px]:grid-cols-[280px_minmax(0,1fr)]">
              <IdentityPanel student={student} onEdit={() => setEditing(true)} />
              <div className="min-w-0">
                <TabBar tab={tab} onTab={setTab} />
                <div role="tabpanel" id="student-tab-panel" className="@container" aria-labelledby={`student-tab-${tab}`}>
                  {tab === "overview" ? <Overview student={student} latest={terms[0]} onTab={setTab} /> : null}
                  {tab === "courses"
                    ? terms.length
                      ? terms.map((t) => <TermCourses key={`${t.semester}-${t.year}`} term={t} dept={student.currentDiploma} />)
                      : NO_COURSES
                    : null}
                  {tab === "fees" ? <StudentFees studentId={student.id} studentName={student.name} /> : null}
                  {tab === "details" ? <PersonalDetails student={student} /> : null}
                </div>
              </div>
              {editing ? <ClassicStudentModal student={student} onClose={() => setEditing(false)} /> : null}
            </div>
          )}
        </QueryView>
      </div>
    </PageContainer>
  );
}
