import type { BadgeProps } from "@/components/ui/badge";
import { USER_ROLE_LABELS, UserRole, UserStatus } from "@portal/shared/enums";

export const statusLabels: Record<UserStatus, string> = {
  ACTIVE: "Active",
  INACTIVE: "Inactive",
  SUSPENDED: "Suspended",
  PENDING_PASSWORD_CHANGE: "Pending password change",
  ARCHIVED: "Archived",
  LOCKED: "Locked",
};

export const statusBadgeVariant: Record<UserStatus, NonNullable<BadgeProps["variant"]>> = {
  ACTIVE: "success",
  INACTIVE: "secondary",
  SUSPENDED: "destructive",
  PENDING_PASSWORD_CHANGE: "warning",
  ARCHIVED: "outline",
  LOCKED: "destructive",
};

export const roleLabels = USER_ROLE_LABELS;

export const roleBadgeVariant: Record<UserRole, NonNullable<BadgeProps["variant"]>> = {
  ADMIN: "default",
  TEACHER: "secondary",
  STUDENT: "outline",
  SALES: "warning",
  SALES_LEAD: "warning",
};

export const roleOptions = [UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT, UserRole.SALES, UserRole.SALES_LEAD] as const;

// All statuses a user can be in, for the table's status filter dropdown.
export const allStatuses = [
  UserStatus.ACTIVE,
  UserStatus.INACTIVE,
  UserStatus.SUSPENDED,
  UserStatus.PENDING_PASSWORD_CHANGE,
  UserStatus.ARCHIVED,
  UserStatus.LOCKED,
] as const;

// Statuses an admin can set directly. Suspend did the same as deactivate and
// accounts are deleted rather than archived; SUSPENDED and ARCHIVED remain
// only for older accounts, which can be reactivated.
export const settableStatuses = [UserStatus.ACTIVE, UserStatus.INACTIVE] as const;
