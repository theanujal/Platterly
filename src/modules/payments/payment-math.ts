// Client-safe: the rules for what an order owes and what each payment kind means.
import { countryOf } from "@platterly/contract/country";
import { todayStartInZone } from "@/lib/time/timezone";
export type OrderPaymentState = "UNPAID" | "PARTIALLY_PAID" | "PAID";

export type CustomerPaymentMethod = "UPI" | "CARD" | "NET_BANKING" | "CASH" | "BANK_TRANSFER";
const INDIA_METHODS: readonly CustomerPaymentMethod[] = ["UPI", "CARD", "NET_BANKING", "CASH", "BANK_TRANSFER"];
const ABROAD_METHODS: readonly CustomerPaymentMethod[] = ["CASH", "CARD", "BANK_TRANSFER"];

/** Razorpay, UPI and pay links: India only (W8). Unknown country = India. */
export const onlinePaymentsIn = (countryCode: string | null | undefined): boolean => countryOf(countryCode).onlinePayments.length > 0;

/** The ways a team can record a customer's payment: India as before; abroad no UPI or net banking (W8). */
export const paymentMethodsFor = (countryCode: string | null | undefined): readonly CustomerPaymentMethod[] => (onlinePaymentsIn(countryCode) ? INDIA_METHODS : ABROAD_METHODS);

/** Order statuses from which the customer has approved the menu and price, so the team may take money against it. */
const CUSTOMER_APPROVED_STATUSES = ["APPROVED", "SENT_TO_KITCHEN", "COMPLETED"];
export const PAYMENT_BLOCKED_TEXT = "Payments can be recorded once the customer approves the menu.";
export function customerHasApproved(orderStatus: string): boolean {
  return CUSTOMER_APPROVED_STATUSES.includes(orderStatus);
}

export function derivePaymentState(total: number, confirmedPaid: number): OrderPaymentState {
  if (total > 0 && confirmedPaid + 0.005 >= total) return "PAID";
  return confirmedPaid > 0 ? "PARTIALLY_PAID" : "UNPAID";
}

/** Midnight (UTC) of today's calendar day in the business's time zone (India unless it chose another): event dates are stored as UTC midnight of their day, so this compares like with like. */
export const tenantTodayStart = todayStartInZone;

/**
 * Overdue (AJ, 2026-10-12): calculated, never stored. An order is overdue when money is still owed (Unpaid or
 * Partially Paid), its event has ended (the last day, `eventEndDate`, is before today in India) and it is not cancelled.
 */
export function isPaymentOverdue(order: { status: string; paymentStatus: OrderPaymentState; eventEndDate: Date }, now: Date, timeZone?: string): boolean {
  if (order.status === "CANCELLED" || order.paymentStatus === "PAID") return false;
  return order.eventEndDate.getTime() < tenantTodayStart(now, timeZone).getTime();
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Cash in a country with no small coins (CA, AU: 0.05): the nearest step, worked in whole cents. `null` leaves the amount. */
export function roundCash(amount: number, step: number | null): number {
  if (!step) return amount;
  const stepCents = Math.round(step * 100);
  return (Math.round(Math.round(amount * 100) / stepCents) * stepCents) / 100;
}
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

/** The Advance option: a percentage of the order total, never more than what is still owed. */
export function advanceAmount(total: number, confirmedPaid: number, percent: number): number {
  const balance = Math.max(round2(total - confirmedPaid), 0);
  return Math.min(round2((total * percent) / 100), balance);
}

/** Razorpay's payment.method values mapped to ours; anything unknown stays UPI-like generic. */
export function paymentMethodForRazorpay(method: string): "UPI" | "CARD" | "NET_BANKING" | "BANK_TRANSFER" {
  switch (method) {
    case "card":
      return "CARD";
    case "netbanking":
      return "NET_BANKING";
    case "bank_transfer":
    case "emandate":
      return "BANK_TRANSFER";
    default:
      return "UPI";
  }
}
