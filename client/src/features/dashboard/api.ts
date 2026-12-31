import { useQuery } from "@tanstack/react-query";

import { apiGet } from "@/lib/api";

import type { StudentDashboardData, TeacherDashboardData } from "./types";

export type DashboardResponse =
  | { role: "ADMIN" }
  | { role: "TEACHER"; data: TeacherDashboardData }
  | { role: "STUDENT"; data: StudentDashboardData };

export function useDashboard() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<DashboardResponse>("/dashboard"),
  });
}
