import type { DurationUnit, ProgramType } from "@portal/shared/academics/programs";

/** Academic records as the API returns them (dates revived to Date by lib/api.ts). */

export interface ProgrammeCategory {
  id: number;
  key: string;
  slug: string;
  label: string;
  description: string;
  icon: string;
  color: string;
  bg: string;
  position: number;
}

export interface BatchDetail {
  name: string;
  year: number | null;
}

/** One run of a program (2027-ABS-01), with its own dates ("YYYY-MM-DD"). */
export interface ProgramBatch {
  name: string;
  startsOn: string;
  endsOn: string;
  /** Last day its students can register for courses. */
  registerBy: string;
}

export interface ProgramBatchRow extends ProgramBatch {
  department: { id: number; code: string; name: string; category: string; color: string; bg: string };
  sections: number;
  courses: number;
  students: number;
}

/** Per batch: its sections, the diplomas they are in, and its students (each counted once). */
export interface BatchCounts {
  sections: number;
  diplomas: number;
  students: number;
}

export interface ExtraFee {
  id: number;
  name: string;
  amount: number;
}

export interface SchemeEntry {
  id: number;
  type: string;
  component: "THEORY" | "PRACTICAL";
  weightage: number;
}

export interface TeacherRef {
  id: number;
  name: string;
  email: string;
  phone?: string;
}

export interface ClassroomRef {
  id: string;
  code: string;
  status: string;
}

export interface DepartmentRef {
  id: number;
  name: string;
  code: string;
  semester: number;
  category?: string;
  color?: string;
  bg?: string;
}

export interface Course {
  id: number;
  code: string;
  name: string;
  creditHours: number;
  fee: number;
  discountRate: number;
  theoryPercent: number;
  departmentId: number;
  department?: DepartmentRef & { category: string };
  extraFees?: ExtraFee[];
  assessmentScheme?: SchemeEntry[];
  status: "ACTIVE" | "INACTIVE";
  totalFee?: number;
}

export interface SectionCourseLink {
  id: number;
  sectionId: number;
  courseId: number;
  teacherId: number | null;
  course: Course;
  teacher: TeacherRef | null;
  classroom?: ClassroomRef | null;
}

export interface SectionSummary {
  id: number;
  label: string;
  batch: string;
  departmentId: number;
  courseLinks: SectionCourseLink[];
  _count: { students: number };
}

export interface Department {
  id: number;
  name: string;
  code: string;
  color: string;
  bg: string;
  description: string;
  head: string;
  category: string;
  /** The three below are null on programs added before they were asked for. */
  type: ProgramType | null;
  durationCount: number | null;
  durationUnit: DurationUnit | null;
  /** Its own batches, latest start first. */
  batches: ProgramBatch[];
  semester: number;
  discountRate: number;
  fee: number;
  netFee: number;
  studentsCount: number;
  courses: Course[];
  sections: SectionSummary[];
}

export interface CourseDetail extends Course {
  department: DepartmentRef & { category: string };
  extraFees: ExtraFee[];
  assessmentScheme: SchemeEntry[];
  sectionLinks: (Omit<SectionCourseLink, "course"> & {
    section: { id: number; label: string; batch: string; departmentId: number };
  })[];
}

export interface SectionStudent {
  id: number;
  name: string;
  rollNo: string;
  email: string;
  phone: string;
  batch: string;
  section: string;
}

export interface SectionDetail {
  id: number;
  label: string;
  batch: string;
  departmentId: number;
  department: DepartmentRef & { category: string };
  students: SectionStudent[];
  courseLinks: SectionCourseLink[];
}
