/**
 * Customers ordering through the public storefront (Public Menu URL, QR,
 * Iframe) need at least 2 days' notice: today and tomorrow can't be picked
 * (AJ, 2026-09-27). The kitchen team is not held to this — the admin Create
 * Order form allows today and tomorrow, and neither side allows a past date.
 * Pure (no "server-only") so the public form and the server share one rule.
 */
import { addDaysIso, dayKeyInZone } from "@/lib/time/date-range";

export const PUBLIC_MIN_LEAD_DAYS = 2;

/** The earliest "YYYY-MM-DD" a customer may choose, from today in `timeZone` (the server passes the kitchen's, #159; the browser its own). */
export function earliestPublicEventDate(timeZone: string, now: Date = new Date()): string {
  return addDaysIso(dayKeyInZone(now, timeZone), PUBLIC_MIN_LEAD_DAYS);
}
