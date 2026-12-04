/**
 * "No backdated orders" (AJ, 2026-09-27) for the kitchen team's own forms
 * (Create / edit Order, the linked Event). They may book today and tomorrow;
 * only a date that has already gone is refused. Customers ordering through the
 * public storefront are held to 2 days' notice instead — see
 * menu-approvals/public-lead-time.ts. Pure, so it is unit-testable.
 *
 * Days are compared by calendar day: today in the kitchen's own time zone (#159,
 * not the server's), the event date as its own UTC day (event dates are stored as
 * UTC midnight). `unchangedFrom` is the date the record already has: an existing
 * order or event keeps its own (possibly past) date, so only a date being newly
 * chosen is refused.
 */
import { dayKeyInZone } from "@/lib/time/date-range";

export function daysFromToday(date: Date, timeZone: string, now: Date = new Date()): number {
  const startOfToday = Date.parse(`${dayKeyInZone(now, timeZone)}T00:00:00Z`);
  const startOfDate = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.round((startOfDate - startOfToday) / 86_400_000);
}

export function isBackdated(date: Date, timeZone: string, unchangedFrom?: Date, now: Date = new Date()): boolean {
  if (daysFromToday(date, timeZone, now) >= 0) return false;
  if (unchangedFrom && daysFromToday(date, timeZone, now) === daysFromToday(unchangedFrom, timeZone, now)) return false;
  return true;
}
