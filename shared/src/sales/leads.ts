import { z } from "zod";

import { instituteToday, isDay } from "./dates";

export const LEAD_STAGES = ["NEW", "CONTACTED", "VISITED", "FORM_SENT", "ADMITTED", "LOST"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  NEW: "New",
  CONTACTED: "Contacted",
  VISITED: "Visited",
  FORM_SENT: "Form sent",
  ADMITTED: "Admitted",
  LOST: "Lost",
};
/** Stages people set. "Form sent" and "Admitted" follow from the admission form itself. */
export const MANUAL_STAGES = ["NEW", "CONTACTED", "VISITED", "LOST"] as const;
export type ManualStage = (typeof MANUAL_STAGES)[number];
export const isManualStage = (stage: LeadStage): stage is ManualStage => (MANUAL_STAGES as readonly string[]).includes(stage);

export const LEAD_SOURCES = ["WALK_IN", "PHONE", "WHATSAPP", "FACEBOOK", "INSTAGRAM", "WEBSITE", "REFERRAL", "EVENT", "OTHER"] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  WALK_IN: "Walk-in",
  PHONE: "Phone call",
  WHATSAPP: "WhatsApp",
  FACEBOOK: "Facebook",
  INSTAGRAM: "Instagram",
  WEBSITE: "Website",
  REFERRAL: "Referral",
  EVENT: "Event",
  OTHER: "Other",
};

/** What a team member can log; the other activity types are written by the portal. */
export const LOGGED_ACTIVITIES = ["CALL", "WHATSAPP", "VISIT", "NOTE"] as const;
export type LoggedActivity = (typeof LOGGED_ACTIVITIES)[number];
export type LeadActivityType = LoggedActivity | "STAGE" | "OWNER" | "FORM";
export const LOGGED_ACTIVITY_LABELS: Record<LoggedActivity, string> = {
  CALL: "Call",
  WHATSAPP: "WhatsApp",
  VISIT: "Visit",
  NOTE: "Note",
};

export type AdmissionFormStatus = "OPEN" | "SUBMITTED" | "RETURNED" | "APPROVED" | "CANCELLED";

export const LOST_REASONS = [
  "Fees too high",
  "Chose another institute",
  "Not eligible",
  "No response",
  "Timing or location",
  "Not interested any more",
  "Other",
] as const;

/** Who the contact person is to the student; "Self" when the student is the contact. */
export const CONTACT_RELATIONSHIPS = ["Self", "Father", "Mother", "Brother", "Sister", "Uncle", "Aunt", "Grandparent", "Spouse", "Other"] as const;

export const MAX_IMPORT_ROWS = 500;
export const ADMISSION_LINK_DAYS = 7;
export const ADMISSION_TOKEN_HEADER = "x-admission-token";

/** The same number however it's typed: "+92 300-1234567", "0092300..." and "0300 1234567" all give 03001234567. */
export function phoneKey(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^0092|^92(?=\d{10}$)/, "0");
  return /^3\d{9}$/.test(digits) ? `0${digits}` : digits;
}

/** The number for a wa.me link: international, digits only. */
export const whatsappNumber = (phone: string) => phoneKey(phone).replace(/^0/, "92");

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((value) => value || null);

export const daySchema = (message: string) => z.string({ error: message }).refine(isDay, { message });

/** A lead as staff enter it: used by the form, the import preview and the server. */
export const leadInputSchema = z.object({
  studentName: z
    .string({ error: "Student name is required" })
    .trim()
    .min(2, "Student name must be at least 2 characters")
    .max(100, "Student name is too long"),
  contactName: optionalText(100, "Contact name is too long"),
  contactRelationship: optionalText(40, "Relationship is too long"),
  phone: z
    .string({ error: "Phone number is required" })
    .trim()
    .min(1, "Phone number is required")
    .max(30, "Phone number is too long")
    .refine((value) => /^[\d\s()+-]+$/.test(value) && phoneKey(value).length >= 7 && phoneKey(value).length <= 15, {
      message: "Enter a valid phone number",
    }),
  email: optionalText(255, "Email is too long").refine((value) => value === null || z.email().safeParse(value).success, {
    message: "Invalid email address",
  }),
  programme: optionalText(60, "Pick a valid programme"),
  source: z.enum(LEAD_SOURCES, { error: "Choose a source from the list" }),
  enquiredOn: daySchema("Enquiry date is required")
    .refine((day) => day >= "2000-01-01", { message: "Enter a valid enquiry date" })
    .refine((day) => day <= instituteToday(), { message: "Enquiry date can't be in the future" }),
  notes: optionalText(2000, "Notes can be at most 2000 characters"),
});
export type LeadInput = z.input<typeof leadInputSchema>;
export type LeadValues = z.output<typeof leadInputSchema>;
