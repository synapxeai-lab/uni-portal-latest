import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { ActionResult } from "@portal/shared/action-result";
import { managesSales, UserRole } from "@portal/shared/enums";
import type { StudentDocumentType } from "@portal/shared/files/student-documents";
import type { AdmissionFormStatus, LeadActivityType, LeadSource, LeadStage } from "@portal/shared/sales/leads";

import { UNIVERSITY_KEY } from "@/features/academics/api";
import type { StudentDocument } from "@/features/academics/components/people-dialogs";
import { apiAction, apiGet } from "@/lib/api";
import { useSession } from "@/lib/auth";
import { queryClient } from "@/lib/query-client";

/** Every sales query lives under this key, so one change refreshes them all (as CacheTags.SALES does on the server). */
const SALES_KEY = "sales";

/** Days ("YYYY-MM-DD") are plain strings; instants are Dates. */
export interface Lead {
  id: number;
  studentName: string;
  contactName: string | null;
  contactRelationship: string | null;
  phone: string;
  email: string | null;
  programme: string | null;
  source: LeadSource;
  enquiredOn: string;
  notes: string | null;
  stage: LeadStage;
  lostReason: string | null;
  lostOn: string | null;
  admittedOn: string | null;
  nextFollowUpOn: string | null;
  studentId: number | null;
  updatedAt: Date;
  owner: { id: string; name: string } | null;
  admissionForm: { status: AdmissionFormStatus; expiresAt: Date; submittedAt: Date | null; correctionNote: string | null } | null;
}

export interface LeadActivity {
  id: number;
  type: LeadActivityType;
  text: string;
  authorName: string;
  createdAt: Date;
}

export interface LeadList {
  leads: Lead[];
  total: number;
  page: number;
  pageSize: number;
  stages: Record<LeadStage, number>;
}

export interface LeadBoard {
  stages: Record<LeadStage, number>;
  columns: { stage: LeadStage; leads: Lead[] }[];
}

export interface SalesOptions {
  programmes: { key: string; label: string }[];
  team: { id: string; name: string; role: string; assignable: boolean }[];
}

export interface SalesReport {
  from: string;
  to: string;
  today: string;
  totals: { generated: number; matured: number; lost: number; converted: number };
  trend: { unit: "day" | "week" | "month"; points: { start: string; generated: number; matured: number }[] };
  stages: { stage: LeadStage; count: number }[];
  sources: { source: LeadSource; generated: number; converted: number }[];
  lostReasons: { reason: string; count: number }[];
  month: string;
  team: {
    id: string;
    name: string;
    canHaveTarget: boolean;
    generated: number;
    matured: number;
    lost: number;
    converted: number;
    monthMatured: number;
    target: number | null;
  }[];
  followUps: { total: number; overdue: number; leads: Lead[] };
  awaitingReview: number;
}

export interface AdmissionSummary {
  status: AdmissionFormStatus;
  submittedAt: Date | null;
  correctionNote: string | null;
  documents: number;
  lead: { id: number; studentName: string; phone: string; programme: string | null; owner: { name: string } | null };
}

export interface AdmissionReview {
  status: AdmissionFormStatus;
  submittedAt: Date | null;
  correctionNote: string | null;
  answers: Record<string, string | number> | null;
  documents: StudentDocument[];
  matches: { id: number; name: string; rollNo: string }[];
  lead: { id: number; studentName: string; phone: string; stage: LeadStage; studentId: number | null; owner: { name: string } | null };
}

/** What a parent's link opens. */
export type AdmissionFormView =
  | { submitted: true }
  | {
      submitted: false;
      expiresAt: Date;
      programmes: { key: string; label: string }[];
      answers: Record<string, string | number | null>;
      correctionNote: string | null;
      documents: { id: string; type: StudentDocumentType; fileName: string }[];
    };

/** GET hook for one /api/sales endpoint; `path` is also the cache key. */
export function useSalesQuery<T>(path: string | null, options: { keepPrevious?: boolean } = {}) {
  return useQuery({
    queryKey: [SALES_KEY, path],
    queryFn: () => apiGet<T>(`/sales${path}`),
    enabled: path !== null,
    placeholderData: options.keepPrevious ? keepPreviousData : undefined,
  });
}

const NO_OPTIONS: SalesOptions = { programmes: [], team: [] };
export const useSalesOptions = () => useSalesQuery<SalesOptions>("/options").data ?? NO_OPTIONS;

/** A sales mutation; refreshes every sales query on success (and the academic records after an admission). */
export async function salesAction<T = { message?: string }>(
  method: "post" | "put" | "delete",
  path: string,
  body?: unknown,
  { admits = false }: { admits?: boolean } = {},
): Promise<ActionResult<T>> {
  const result = await apiAction<T>(method, `/sales${path}`, body);
  if (result.status === "success") {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: [SALES_KEY] }),
      ...(admits ? [queryClient.invalidateQueries({ queryKey: [UNIVERSITY_KEY] })] : []),
    ]);
  }
  return result;
}

/** Who is looking: Sales Leads and admins (`manages`) change every lead, members only their own. */
export function useSalesUser() {
  const user = useSession().data?.user;
  const manages = Boolean(user && managesSales(user.role));
  return {
    id: user?.id ?? "",
    /** Only admins admit students, open their documents and delete leads. */
    isAdmin: user?.role === UserRole.ADMIN,
    manages,
    canEdit: (lead: Pick<Lead, "owner">) => manages || (Boolean(user) && lead.owner?.id === user?.id),
  };
}
