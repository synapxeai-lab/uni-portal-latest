import {
  Backpack,
  BookMarked,
  CalendarCheck,
  CalendarClock,
  GraduationCap,
  Layers,
  Library,
  Presentation,
  Receipt,
  ReceiptText,
  UserRoundX,
} from "lucide-react";

import { isTerm, periodLabel } from "@portal/shared/academics/terms";

import { StatCard } from "@/components/page/stat-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import Link from "@/components/ui/link";
import { DashboardSection } from "@/features/dashboard/components/dashboard-section";
import { DashboardStatGrid } from "@/features/dashboard/components/dashboard-stat-grid";

import { useUniversityQuery } from "../api";
import { formatRs, ordinal } from "./ui";

interface Periods {
  semester: { semester: string; year: number; semesterStart: Date | null; semesterEnd: Date | null } | null;
  registration: { semester: string; year: number; startDate: Date; endDate: Date; status: string } | null;
}
type Summary =
  | (Periods & {
      role: "ADMIN";
      counts: { teachers: number; students: number; programmes: number; diplomas: number; courses: number; offerings: number; unassigned: number };
      fees: { pendingApprovals: number; unpaid: number };
    })
  | (Periods & {
      role: "TEACHER";
      teaching: {
        sectionId: number;
        courseId: number;
        course: { code: string; name: string; creditHours: number };
        section: { label: string; batch: string; department: { code: string } };
        classroomId: string | null;
        students: number;
      }[];
    })
  | (Periods & {
      role: "STUDENT";
      profile: { rollNo: string; batch: string; section: string; semester: number | null; diploma: { name: string; code: string } | null } | null;
      /** Registered for every course they can take: nothing left to announce. */
      registrationComplete?: boolean;
      registeredCredits: number | null;
      cgpa: number | null;
      attendance: number | null;
      fees: { due: number; awaitingApproval: boolean };
    });

const titleCase = (value: string) => value.charAt(0) + value.slice(1).toLowerCase();
/** "Fall 2026 semester", or a student's own batch with its dates. */
const runningLabel = (semester: NonNullable<Periods["semester"]>) =>
  isTerm(semester.semester)
    ? `${periodLabel(semester)} semester`
    : `${periodLabel(semester)}${semester.semesterStart && semester.semesterEnd ? `: ${day(semester.semesterStart)} - ${day(semester.semesterEnd)}` : ""}`;
const day = (value: Date) => value.toLocaleDateString(undefined, { dateStyle: "medium" });

/** The current term and registration window, shown to every role. */
function TermBanner({ semester, registration, registerHref }: Periods & { registerHref?: string }) {
  const open = registration?.status === "ACTIVE";
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3 p-4">
      <div className="flex items-center gap-3">
        <CalendarClock className="h-5 w-5 text-muted-foreground" aria-hidden />
        <div className="flex flex-col">
          <span className="text-sm font-semibold">
            {semester ? runningLabel(semester) : "No semester running"}
          </span>
          <span className="text-xs text-muted-foreground">
            {registration
              ? `${isTerm(registration.semester) ? `Registration for ${periodLabel(registration)}` : "Course registration"}: ${day(registration.startDate)} - ${day(registration.endDate)}`
              : "No registration scheduled"}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {registration ? (
          <Badge variant={open ? "success" : registration.status === "UPCOMING" ? "info" : "secondary"}>
            Registration {open ? "open" : titleCase(registration.status)}
          </Badge>
        ) : null}
        {open && registerHref ? (
          <Button size="sm" asChild>
            <Link href={registerHref}>Register</Link>
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** University section of the dashboard: term, and the role's own academic numbers. */
export function UniversitySummary() {
  const summary = useUniversityQuery<Summary>("/university/summary").data;
  if (!summary) {
    return null;
  }

  if (summary.role === "ADMIN") {
    const { counts, fees } = summary;
    return (
      <DashboardSection title="University">
        <div className="flex flex-col gap-4">
          <TermBanner {...summary} />
          <DashboardStatGrid>
            <StatCard compact label="Students" value={counts.students} icon={Backpack} href="/admin/students" />
            <StatCard compact tone="info" label="Teachers" value={counts.teachers} icon={Presentation} href="/admin/teachers" />
            <StatCard compact tone="neutral" label="Diplomas" value={counts.diplomas} icon={Layers} hint={`${counts.programmes} programmes`} href="/admin/programmes" />
            <StatCard compact tone="neutral" label="Courses" value={counts.courses} icon={Library} hint={`${counts.offerings} section offerings`} href="/admin/courses" />
            <StatCard
              compact
              tone={counts.unassigned ? "warning" : "success"}
              label="Teachers to be assigned"
              value={counts.unassigned}
              icon={UserRoundX}
              href="/admin/assign-teachers"
            />
            <StatCard
              compact
              tone={fees.pendingApprovals ? "warning" : "success"}
              label="Awaiting approval payments"
              value={fees.pendingApprovals}
              icon={Receipt}
              href="/admin/fees"
            />
            <StatCard
              compact
              tone={fees.unpaid ? "warning" : "success"}
              label="Unpaid fees"
              value={fees.unpaid}
              icon={ReceiptText}
              href="/admin/fees"
            />
          </DashboardStatGrid>
        </div>
      </DashboardSection>
    );
  }

  if (summary.role === "TEACHER") {
    return (
      // Just the term: teachers open their course sections from the Classes page.
      <DashboardSection title="Teaching this term">
        <TermBanner {...summary} />
      </DashboardSection>
    );
  }

  const { profile } = summary;
  return (
    <DashboardSection title="My studies">
      <div className="flex flex-col gap-4">
        {summary.registrationComplete ? null : <TermBanner {...summary} registerHref={profile ? "/registration" : undefined} />}
        {profile ? (
          <DashboardStatGrid>
            <StatCard
              compact
              label="Program"
              value={profile.diploma?.code ?? "-"}
              icon={GraduationCap}
              hint={`${profile.semester ? `${ordinal(profile.semester)} semester · batch` : "Batch"} ${profile.batch}-${profile.section}`}
              href="/my-courses"
            />
            <StatCard
              compact
              tone="info"
              label="Credits registered"
              value={summary.registeredCredits ?? "-"}
              icon={BookMarked}
              href="/registration"
            />
            <StatCard
              compact
              tone={summary.attendance === null ? "neutral" : summary.attendance >= 75 ? "success" : "danger"}
              label="Attendance"
              value={summary.attendance === null ? "-" : `${summary.attendance}%`}
              icon={CalendarCheck}
              href="/my-attendance"
            />
            <StatCard
              compact
              tone="neutral"
              label="CGPA"
              value={summary.cgpa === null ? "-" : summary.cgpa.toFixed(2)}
              icon={GraduationCap}
              href="/transcript"
            />
            <StatCard
              compact
              tone={summary.fees.due ? "warning" : "success"}
              label="Fee due"
              value={formatRs(summary.fees.due)}
              icon={Receipt}
              hint={summary.fees.awaitingApproval ? "A payment is awaiting approval" : undefined}
              href="/fee-challan"
            />
          </DashboardStatGrid>
        ) : (
          <p className="text-sm text-muted-foreground">No student record is linked to your account yet. Contact an administrator.</p>
        )}
      </div>
    </DashboardSection>
  );
}
