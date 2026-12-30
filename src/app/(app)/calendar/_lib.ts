import { todayStartInZone } from "@/lib/time/timezone";
import type { VariantProps } from "class-variance-authority";
import type { badgeVariants } from "@/components/ui/badge";
import type { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUS_LABEL as ORDER_STATUS_LABEL_SHARED, ORDER_STATUS_TONE } from "@/modules/orders/order-status";

const DAY_MS = 86_400_000;

/** Pure UTC "YYYY-MM-DD" arithmetic — matches how Order/Event dates are stored (UTC midnight). */
export function addDays(iso: string, n: number): string {
  return new Date(new Date(`${iso}T00:00:00Z`).getTime() + n * DAY_MS).toISOString().slice(0, 10);
}

export function addMonths(monthKey: string, n: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Today's calendar day in the business's time zone, as "YYYY-MM-DD". */
export function todayIso(timeZone?: string): string {
  return todayStartInZone(new Date(), timeZone).toISOString().slice(0, 10);
}

export function parseMonthParam(raw: string | undefined, today: string): string {
  return raw && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : today.slice(0, 7);
}

export function monthLabel(monthKey: string): string {
  return new Date(`${monthKey}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function formatDay(iso: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { ...opts, timeZone: "UTC" });
}

/** The 42 (6 weeks x 7) "YYYY-MM-DD" cells shown for a month, including adjacent-month days; the week starts on `weekStartsOn` (0 Sunday, 1 Monday). */
export function monthGrid(monthKey: string, weekStartsOn: 0 | 1 = 0): string[] {
  const first = `${monthKey}-01`;
  const weekday = (new Date(`${first}T00:00:00Z`).getUTCDay() - weekStartsOn + 7) % 7;
  const start = addDays(first, -weekday);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

// Same labels/tones as the Orders page (modules/orders/order-status.ts).
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = ORDER_STATUS_LABEL_SHARED;
export const ORDER_STATUS_VARIANT: Record<OrderStatus, NonNullable<VariantProps<typeof badgeVariants>["variant"]>> = ORDER_STATUS_TONE;

export function coversDay(startDate: string, endDate: string, day: string): boolean {
  return startDate <= day && day <= endDate;
}
