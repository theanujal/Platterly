import type { MenuSelectionStatus, OrderPaymentStatus, OrderStatus } from "@/generated/prisma/enums";
import { isPaymentOverdue } from "@/modules/payments/payment-math";
import { dateOnly, sameDateOnly, todayStartInZone } from "@/lib/time/timezone";
import type { Tone } from "./order-status";
import type { Locale } from "@platterly/messages";
import { NUMBER_LOCALE, intlLocale } from "@/lib/format/locale";

/**
 * Orders card (AJ, 2026-09-26) — the derived, display-only values the card
 * shows on top of the raw Order row. Pure and not "server-only"-guarded, so
 * the rules are unit-testable without a DB and can't drift from what's
 * rendered.
 *
 * Tones are the shared Badge legend (see Tone in order-status.ts).
 */
// Same in every language (NUMBER_LOCALE).
const INR_WHOLE = new Intl.NumberFormat(NUMBER_LOCALE, { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const INR_FRACTIONAL = new Intl.NumberFormat(NUMBER_LOCALE, { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Indian digit grouping, paise only when there are some: ₹60,000 but ₹1,21,558.14. */
export function formatAmount(amount: number): string {
  return Number.isInteger(amount) ? INR_WHOLE.format(amount) : INR_FRACTIONAL.format(amount);
}

/** Always two decimals with Indian grouping (₹64,440.00) — the list view's Total column, where amounts line up in a column. */
export function formatAmountExact(amount: number): string {
  return INR_FRACTIONAL.format(amount);
}

export type { Tone };

const DAY_MS = 86_400_000;

/** Order/Event dates are stored as UTC midnight (see calendar.ts), so compare UTC days. */
function utcDay(d: Date): number {
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / DAY_MS);
}

/** Today's day number in the business's time zone, comparable with `utcDay` of a stored event date. */
function todayDay(now: Date, timeZone?: string): number {
  return utcDay(todayStartInZone(now, timeZone));
}

export interface EventCountdown {
  /** Small label above the value — "Starts in" only while the event is still ahead. */
  caption: string;
  label: string;
  tone: Tone;
  /** What the label says, for a page that words it in the person's language: "days" (with `days`), "today", "ongoing" or "ended". */
  kind: "days" | "today" | "ongoing" | "ended";
  days: number;
}

/** Within this many days an upcoming event turns from success to warning. */
const IMMINENT_DAYS = 2;

export function getEventCountdown(start: Date, end: Date, orderStatus: OrderStatus, now: Date = new Date(), timeZone?: string): EventCountdown | null {
  if (orderStatus === "CANCELLED") return null;
  const today = todayDay(now, timeZone);
  const daysUntil = utcDay(start) - today;

  if (daysUntil > 0) {
    return {
      caption: "Starts in",
      label: `${daysUntil} ${daysUntil === 1 ? "day" : "days"}`,
      tone: daysUntil <= IMMINENT_DAYS ? "yellow" : "success",
      kind: "days",
      days: daysUntil,
    };
  }
  if (daysUntil === 0) return { caption: "Event", label: "Today", tone: "orange", kind: "today", days: 0 };
  if (utcDay(end) >= today) return { caption: "Event", label: "Ongoing", tone: "info", kind: "ongoing", days: 0 };
  return { caption: "Event", label: "Ended", tone: "neutral", kind: "ended", days: 0 };
}

/**
 * The countdown as the card shows it (AJ, 2026-09-27): always there for an
 * order that hasn't ended ("5 days", "1 day", "Today", "Ongoing"), so Starts in
 * is never missing even when the date cell already reads Today / Tomorrow. Only
 * "Ended" (and a cancelled order) drops out — AJ asked for that to disappear.
 */
export function getCardCountdown(start: Date, end: Date, orderStatus: OrderStatus, now: Date = new Date(), timeZone?: string): EventCountdown | null {
  const countdown = getEventCountdown(start, end, orderStatus, now, timeZone);
  return countdown?.label === "Ended" ? null : countdown;
}

export interface MenuApprovalSummary {
  title: string;
  detail: string;
  tone: Tone;
  /** The status the title and detail describe, for a page that words them in the person's language. */
  status: MenuSelectionStatus;
}

// Same tone mapping as the Menu Approvals page's own status badges
// (menu-approvals/page.tsx), so a status never changes color between pages.
const MENU_APPROVAL_COPY: Record<MenuSelectionStatus, { title: string; detail: string; tone: Tone }> = {
  DRAFT: { title: "Needs review", detail: "Check the menu, then send it to the customer for approval.", tone: "cyan" },
  SENT_TO_CUSTOMER: { title: "Menu sent", detail: "Waiting for customer approval.", tone: "info" },
  CUSTOMER_REVIEWING: { title: "Updated menu sent", detail: "Waiting for the customer to review it.", tone: "info" },
  CHANGES_REQUESTED: { title: "Customer requested changes", detail: "Update the menu and send it again.", tone: "pink" },
  CUSTOMER_APPROVED: { title: "Customer approved the menu", detail: "Send it to the kitchen when everything is ready.", tone: "success" },
  FINAL_LOCKED: { title: "Sent to the kitchen", detail: "The menu is final.", tone: "success" },
};

// Workflow order (schema enum order = progress order). An Order can own
// several Events, each with its own MenuSelection; the card surfaces the
// least-advanced one, since that's the one still needing somebody's attention.
const MENU_APPROVAL_ORDER: MenuSelectionStatus[] = [
  "DRAFT",
  "SENT_TO_CUSTOMER",
  "CUSTOMER_REVIEWING",
  "CHANGES_REQUESTED",
  "CUSTOMER_APPROVED",
  "FINAL_LOCKED",
];

export function summarizeMenuApproval(
  selections: { status: MenuSelectionStatus; currentVersion: number }[],
  orderStatus: OrderStatus,
): MenuApprovalSummary | null {
  // A finished or cancelled order has no approval left to wait on.
  if (selections.length === 0 || orderStatus === "CANCELLED" || orderStatus === "COMPLETED") return null;

  const current = selections.reduce((least, s) =>
    MENU_APPROVAL_ORDER.indexOf(s.status) < MENU_APPROVAL_ORDER.indexOf(least.status) ? s : least,
  );
  return { ...MENU_APPROVAL_COPY[current.status], status: current.status };
}

export interface PaymentBreakdown {
  label: string;
  tone: Tone;
  /** One line under the badge, e.g. "₹60,000 paid · ₹61,558.14 pending". */
  summary: string;
  /** The state and amounts behind label and summary, for a page that words them in the person's language. */
  kind: OrderPaymentStatus | "OVERDUE";
  paid: number;
  pending: number;
}

/**
 * `advance` is only the amount collected while PARTIALLY_PAID — a PAID order
 * may still carry advance 0 (order-form.tsx only requires Advance for
 * Partially Paid), so PAID is treated as fully collected rather than trusting
 * `total - advance`.
 */
export function getPaymentBreakdown(
  order: { total: number; advance: number; paymentStatus: OrderPaymentStatus; status: OrderStatus; eventEndDate: Date },
  now: Date,
  timeZone?: string,
): PaymentBreakdown {
  if (order.paymentStatus === "PAID") return { label: "Paid", tone: "success", summary: "Paid in full", kind: "PAID", paid: order.total, pending: 0 };
  const paid = order.paymentStatus === "UNPAID" ? 0 : Math.min(order.advance, order.total);
  const pending = Math.max(order.total - paid, 0);
  // Overdue is calculated, not stored (AJ, 2026-10-12): see isPaymentOverdue.
  if (isPaymentOverdue(order, now, timeZone)) return { label: "Overdue", tone: "danger", summary: `${formatAmount(pending)} overdue`, kind: "OVERDUE", paid, pending };
  if (order.paymentStatus === "UNPAID") return { label: "Unpaid", tone: "danger", summary: `${formatAmount(order.total)} pending`, kind: "UNPAID", paid, pending };
  return { label: "Partially Paid", tone: "info", summary: `${formatAmount(paid)} paid · ${formatAmount(pending)} pending`, kind: "PARTIALLY_PAID", paid, pending };
}

/** Guests shown on the card: the explicit total, else the sum of the age-band counts, else null. */
export function getGuestCount(order: {
  totalParticipants: number | null;
  adultCount: number | null;
  childBelow5Count: number | null;
  child5To10Count: number | null;
}): number | null {
  if (order.totalParticipants) return order.totalParticipants;
  const sum = (order.adultCount ?? 0) + (order.childBelow5Count ?? 0) + (order.child5To10Count ?? 0);
  return sum > 0 ? sum : null;
}

function formatDay(date: Date, withYear = true, locale: Locale = "en") {
  return dateOnly(date, intlLocale(locale), { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) });
}

/**
 * "26 Sept 2026", "5–6 Dec 2026" for a multi-day event within one month, else
 * "28 Nov – 2 Dec 2026".
 */
export function formatEventDates(start: Date, end: Date, locale: Locale = "en"): string {
  if (sameDateOnly(start, end)) return formatDay(start, true, locale);
  if (locale !== "en") return formatDateRange(start, end, locale);
  if (start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()) return `${start.getUTCDate()}–${formatDay(end, true, locale)}`;
  return `${formatDay(start, false, locale)} – ${formatDay(end, true, locale)}`;
}

/**
 * "28 Nov – 2 Dec 2026" in English. Other languages let Intl order the range:
 * gluing a start day onto a year-first end date gave "20–2026 ഡിസം 21" in kn/ml.
 */
export function formatDateRange(start: Date, end: Date, locale: Locale = "en"): string {
  if (locale !== "en") return new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).formatRange(start, end);
  return `${formatDay(start, false)} – ${formatDay(end, true)}`;
}

/**
 * "Today" / "Tomorrow" for an event starting then, otherwise the date(s) —
 * one value, never both (AJ, 2026-09-26). A multi-day event already under way
 * keeps its range, since "Today" would hide that it started earlier.
 */
export function formatEventWhen(start: Date, end: Date, now: Date = new Date(), timeZone?: string, locale: Locale = "en", words: { today: string; tomorrow: string } = { today: "Today", tomorrow: "Tomorrow" }): string {
  const daysUntil = utcDay(start) - todayDay(now, timeZone);
  if (daysUntil === 0) return words.today;
  if (daysUntil === 1) return words.tomorrow;
  return formatEventDates(start, end, locale);
}

/**
 * The Venue / Building Name only (AJ, 2026-09-26) — never the full address,
 * which is too long for a card and has its own field on the Order.
 */
export function getOrderLocation(order: { venue: string | null }): string | null {
  return order.venue?.trim() || null;
}
