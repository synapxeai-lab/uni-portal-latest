import Link from "@/components/ui/link";
import { AlertCircle, Archive, BookOpen, CheckCircle2, ChevronRight, ListTodo } from "lucide-react";

import { StatCard } from "@/components/page/stat-card";
import { Card } from "@/components/ui/card";

import type { StudentDashboardData } from "../types";
import { DashboardSection } from "./dashboard-section";
import { DashboardStatGrid } from "./dashboard-stat-grid";
import { UpcomingDeadlinesList } from "./upcoming-deadlines-list";

const ATTENTION_LINKS = [
  {
    href: "/todo?tab=missing",
    label: "Missing work",
    description: "Past-due assignments you haven't turned in",
    icon: AlertCircle,
  },
  {
    href: "/todo",
    label: "Full to-do list",
    description: "Everything assigned to you, by due date",
    icon: ListTodo,
  },
  {
    href: "/todo?tab=done",
    label: "Completed work",
    description: "Turned-in and returned assignments",
    icon: CheckCircle2,
  },
] as const;

/** The classes themselves are on the Classes and Archived classes pages. */
export function StudentDashboardView({ data }: { data: StudentDashboardData }) {
  return (
    <div className="flex flex-col gap-8">
      <DashboardStatGrid>
        <StatCard
          compact
          tone="info"
          label="Active classes"
          value={data.activeClassroomCount}
          icon={BookOpen}
          href="/classes"
        />
        <StatCard
          compact
          tone={data.missingAssignmentCount > 0 ? "danger" : "success"}
          label="Missing work"
          value={data.missingAssignmentCount}
          icon={AlertCircle}
          href="/todo?tab=missing"
        />
        <StatCard
          compact
          tone="neutral"
          label="Archived classes"
          value={data.archivedClassroomCount}
          icon={Archive}
          href="/archived"
        />
      </DashboardStatGrid>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <DashboardSection
          title="Upcoming deadlines"
          description="Published assignments due next across your classes."
          className="lg:col-span-2"
        >
          <UpcomingDeadlinesList items={data.upcomingDeadlines} />
        </DashboardSection>

        <DashboardSection title="Needs your attention">
          <Card>
            <ul className="flex flex-col divide-y divide-border">
              {ATTENTION_LINKS.map((link) => {
                const Icon = link.icon;
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="flex items-center gap-3 px-4 py-3 text-sm outline-none transition-colors hover:bg-accent focus-visible:bg-accent"
                    >
                      <Icon className="h-4 w-4 shrink-0 text-link dark:text-gold" aria-hidden />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="font-medium text-foreground">{link.label}</span>
                        <span className="text-xs text-muted-foreground">{link.description}</span>
                      </span>
                      <ChevronRight
                        className="h-4 w-4 shrink-0 text-muted-foreground"
                        aria-hidden
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </Card>
        </DashboardSection>
      </div>
    </div>
  );
}
