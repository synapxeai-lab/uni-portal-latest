import type { LucideIcon } from "lucide-react";
import {
  Archive,
  Award,
  Backpack,
  BookCheck,
  BookMarked,
  Bell,
  BookOpen,
  Calendar,
  FileText,
  CalendarClock,
  CalendarCheck,
  CalendarPlus,
  CalendarRange,
  CalendarX,
  ChartColumn,
  Contact,
  DoorOpen,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  LayoutGrid,
  Library,
  FileCheck2,
  ListPlus,
  NotebookPen,
  Presentation,
  Receipt,
  UserRoundCheck,
  ScrollText,
  Settings,
  Users,
} from "lucide-react";

import { isSalesRole, UserRole } from "@portal/shared/enums";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Roles that can see this item. Omit to show it to everyone. */
  roles?: UserRole[];
  /** Other path prefixes that belong to this item (header title, active state). */
  matches?: string[];
  /** Show a red dot while the user has unread notifications. */
  showUnreadDot?: boolean;
}

export interface NavSection {
  label?: string;
  items: NavItem[];
}

/** Sales logins see only the Sales group, notifications and their settings. */
const ACADEMIC_ROLES = [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT];
const SALES_ROLES = [UserRole.ADMIN, UserRole.SALES, UserRole.SALES_LEAD];

/** The pages a Sales login can open; anything else sends it to the sales dashboard. */
const SALES_PATHS = ["/sales", "/notifications", "/settings", "/profile", "/change-password"];
export const canSalesOpen = (pathname: string) => SALES_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));

export const homeFor = (role: string) => (isSalesRole(role) ? "/sales" : "/dashboard");

export const navSections: NavSection[] = [
  {
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: LayoutGrid, roles: ACADEMIC_ROLES },
      { label: "Notifications", href: "/notifications", icon: Bell, showUnreadDot: true },
    ],
  },
  {
    label: "Schedule",
    items: [
      { label: "Calendar", href: "/calendar", icon: Calendar, roles: ACADEMIC_ROLES },
      { label: "Timetable", href: "/timetable", icon: CalendarClock, roles: ACADEMIC_ROLES },
    ],
  },
  {
    label: "Learning",
    items: [
      {
        label: "To-do",
        href: "/todo",
        icon: ClipboardCheck,
        roles: [UserRole.STUDENT],
      },
      {
        label: "To review",
        href: "/review",
        icon: ClipboardList,
        // Grading submissions is the teachers' job, not the admins'.
        roles: [UserRole.TEACHER],
      },
      { label: "Marks", href: "/marks", icon: BookCheck, roles: [UserRole.TEACHER] },
      { label: "Attendance", href: "/attendance", icon: CalendarCheck, roles: [UserRole.TEACHER] },
      { label: "Grades", href: "/grades", icon: Award, roles: [UserRole.TEACHER] },
      { label: "Classes", href: "/classes", icon: BookOpen, roles: ACADEMIC_ROLES },
      { label: "Archived classes", href: "/archived", icon: Archive, roles: ACADEMIC_ROLES },
    ],
  },
  // Admin groups follow the old University Portal: Academics · People ·
  // Assessment · Finance · Administration. Students' own pages share Academics.
  {
    label: "Academics",
    items: [
      { label: "My courses", href: "/my-courses", icon: BookMarked, roles: [UserRole.STUDENT] },
      { label: "Registration", href: "/registration", icon: NotebookPen, roles: [UserRole.STUDENT] },
      { label: "Attendance", href: "/my-attendance", icon: CalendarCheck, roles: [UserRole.STUDENT] },
      { label: "Marks", href: "/my-marks", icon: BookCheck, roles: [UserRole.STUDENT] },
      { label: "Transcript", href: "/transcript", icon: FileText, roles: [UserRole.STUDENT] },
      { label: "Fee challan", href: "/fee-challan", icon: Receipt, roles: [UserRole.STUDENT] },
      {
        label: "Programmes",
        href: "/admin/programmes",
        icon: GraduationCap,
        roles: [UserRole.ADMIN],
        matches: ["/admin/diplomas"],
      },
      { label: "Courses", href: "/admin/courses", icon: Library, roles: [UserRole.ADMIN] },
      {
        label: "Batches",
        href: "/admin/batches",
        icon: CalendarRange,
        roles: [UserRole.ADMIN],
        matches: ["/admin/sections"],
      },
      {
        label: "Registration",
        href: "/admin/registration",
        icon: CalendarPlus,
        roles: [UserRole.ADMIN],
      },
      { label: "Offer courses", href: "/admin/offerings", icon: ListPlus, roles: [UserRole.ADMIN] },
      {
        label: "Assign teachers",
        href: "/admin/assign-teachers",
        icon: UserRoundCheck,
        roles: [UserRole.ADMIN],
      },
    ],
  },
  {
    label: "People",
    items: [
      { label: "Teachers", href: "/admin/teachers", icon: Presentation, roles: [UserRole.ADMIN] },
      { label: "Students", href: "/admin/students", icon: Backpack, roles: [UserRole.ADMIN] },
      { label: "Users", href: "/admin/users", icon: Users, roles: [UserRole.ADMIN] },
    ],
  },
  {
    label: "Sales",
    items: [
      { label: "Sales Dashboard", href: "/sales", icon: ChartColumn, roles: SALES_ROLES },
      { label: "Sales Leads", href: "/sales/leads", icon: Contact, roles: SALES_ROLES },
      { label: "Admission Forms", href: "/sales/admissions", icon: FileCheck2, roles: [UserRole.ADMIN] },
    ],
  },
  {
    label: "Assessment",
    items: [
      { label: "Attendance", href: "/admin/attendance", icon: CalendarCheck, roles: [UserRole.ADMIN] },
      { label: "Marks", href: "/marks", icon: BookCheck, roles: [UserRole.ADMIN] },
      { label: "Grades", href: "/admin/grades", icon: Award, roles: [UserRole.ADMIN] },
    ],
  },
  {
    label: "Finance",
    items: [{ label: "Fees", href: "/admin/fees", icon: Receipt, roles: [UserRole.ADMIN] }],
  },
  {
    label: "Administration",
    items: [
      // No separate "Admin Dashboard" entry: "Dashboard" (/dashboard) already
      // shows admins the platform-wide dashboard, and /admin redirects there.
      {
        label: "Rooms",
        href: "/admin/rooms",
        icon: DoorOpen,
        roles: [UserRole.ADMIN],
      },
      {
        label: "Timetable clashes",
        href: "/admin/timetable",
        icon: CalendarX,
        roles: [UserRole.ADMIN],
      },
      {
        label: "Audit Logs",
        href: "/admin/audit-logs",
        icon: ScrollText,
        roles: [UserRole.ADMIN],
      },
      // Platform settings open from Settings (admins only), so there's no
      // separate admin nav entry for them.
    ],
  },
  {
    label: "Account",
    items: [{ label: "Settings", href: "/settings", icon: Settings }],
  },
];

export function getVisibleSections(role: UserRole): NavSection[] {
  return navSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => !item.roles || item.roles.includes(role)),
    }))
    .filter((section) => section.items.length > 0);
}

/** Pages that aren't in the sidebar but still need a header title. */
const EXTRA_PAGE_TITLES: Record<string, string> = {
  "/profile": "Profile",
  "/change-password": "Change password",
  "/search": "Search",
};

/**
 * Title shown in the top header: the label of the most specific sidebar item
 * matching the current path (so /classes/123/stream reads "Classes"), or a
 * fixed title for the few pages outside the sidebar.
 */
export function getPageTitle(pathname: string, sections: NavSection[]): string | null {
  const match = sections
    .flatMap((section) => section.items)
    .filter((item) =>
      [item.href, ...(item.matches ?? [])].some(
        (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
      ),
    )
    .sort((a, b) => b.href.length - a.href.length)[0];

  return match?.label ?? EXTRA_PAGE_TITLES[pathname] ?? null;
}
