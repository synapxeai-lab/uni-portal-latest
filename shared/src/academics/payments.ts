import { z } from "zod";

import { instituteToday, isDay } from "../sales/dates";

/** Payments towards a fee challan: students report bank payments, admins record cash. */
export type PaymentMethod = "BANK" | "CASH";
export type PaymentStatus = "PENDING" | "APPROVED" | "REJECTED";
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = { BANK: "Bank payment", CASH: "Cash" };

/** The same transaction number however it's typed: "tx 001-a" and "TX001A". */
export const referenceKey = (reference: string) => reference.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** What the person was shown as due, so a fee that changed meanwhile isn't paid by mistake. */
const amount = z.coerce.number().int().positive();
const MAX_REFERENCE = 60;

/** Only the receipt (a file) is required of the student. */
export const bankPaymentSchema = z.object({
  amount,
  reference: z
    .string()
    .trim()
    .max(MAX_REFERENCE, `Transaction number can be at most ${MAX_REFERENCE} characters`)
    .refine((v) => !v || referenceKey(v).length >= 4, { message: "Enter the full transaction number, or leave it empty" })
    .default(""),
});

export const cashPaymentSchema = z.object({
  amount,
  paidOn: z
    .string({ error: "Payment date is required" })
    .refine(isDay, { message: "Payment date is required", abort: true })
    .refine((day) => day >= "2000-01-01", { message: "Enter a valid payment date" })
    .refine((day) => day <= instituteToday(), { message: "Payment date can't be in the future" }),
  reference: z.string().trim().max(MAX_REFERENCE, `Receipt number can be at most ${MAX_REFERENCE} characters`).default(""),
});

export const rejectPaymentSchema = z.object({
  reason: z
    .string({ error: "Give the student a reason" })
    .trim()
    .min(1, { message: "Give the student a reason", abort: true })
    .max(500, "Reason can be at most 500 characters"),
});

/** The account students pay into, set by an admin in Settings; empty until then. */
export interface PaymentAccount {
  bankName: string;
  title: string;
  number: string;
}
