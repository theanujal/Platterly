import type { Locale } from "@platterly/messages";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import { intlLocale } from "@/lib/format/locale";

// Pure helpers for the review components (moved unchanged from menu-approval-review.tsx).

export function formatCurrency(amount: number) {
  return `₹${amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`; // money: lakh grouping in every language
}

/** "1 Oct 2026, 3:00 pm" in English, in the person's language otherwise. */
export function formatDateTime(date: Date, locale: Locale) {
  return new Date(date).toLocaleString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

// The team edits a menu only while no version of it is with the customer, approved or with the kitchen
// (mirrors EDITABLE_STATUSES in menu-approval.ts, which enforces it server-side).
export const EDITABLE_STATUSES: MenuSelectionStatus[] = ["DRAFT", "CHANGES_REQUESTED"];
export const WITH_CUSTOMER: MenuSelectionStatus[] = ["SENT_TO_CUSTOMER", "CUSTOMER_REVIEWING"];

export const AUTHOR_TONE = { CUSTOMER: "info", KITCHEN: "warning", TEAM: "neutral" } as const;

/** The stage banner under the header: what is going on and what the team does next. Its words are `menuApprovalReview.banner.<code>`. */
export function stageBanner(status: MenuSelectionStatus, currentVersion: number) {
  switch (status) {
    case "CHANGES_REQUESTED":
      return { tone: "danger" as const, code: "changesRequested" as const, version: currentVersion, hasNoteLink: true };
    // A Draft shows no banner: the header already says what the team does (AJ, 2026-10-16).
    case "SENT_TO_CUSTOMER":
    case "CUSTOMER_REVIEWING":
      return { tone: "info" as const, code: "withCustomer" as const, version: currentVersion, hasNoteLink: false };
    case "CUSTOMER_APPROVED":
      return { tone: "info" as const, code: "customerApproved" as const, version: currentVersion, hasNoteLink: false };
    default:
      return null;
  }
}

export const BANNER_CLASS = {
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-info/30 bg-info/10 text-info",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;
