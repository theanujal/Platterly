import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

const DAY: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };

/**
 * "8 Dec 2026": the one place the quotation pages format a day. English keeps the en-IN call they always had; other languages use their
 * Indian variant. A `YYYY-MM-DD` string is read as that calendar day (UTC midnight, shown in UTC so the day never shifts).
 */
export function formatQuotationDay(date: Date | string, locale: Locale, opts: Intl.DateTimeFormatOptions = DAY): string {
  const tag = locale === "en" ? "en-IN" : intlLocale(locale);
  if (typeof date === "string") return new Date(`${date}T00:00:00.000Z`).toLocaleDateString(tag, { ...opts, timeZone: "UTC" });
  return date.toLocaleDateString(tag, opts);
}
