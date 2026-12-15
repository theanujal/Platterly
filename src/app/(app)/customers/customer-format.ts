import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

// English keeps the formats the customers pages always had (en-GB day first, en-US 12-hour time); other languages use their Indian variant.
const tag = (locale: Locale, english: string) => (locale === "en" ? english : intlLocale(locale));

/** "05 Mar 2026"; "—" when there is no date. */
export function formatCustomerDay(date: Date | null, locale: Locale): string {
  return date ? date.toLocaleDateString(tag(locale, "en-GB"), { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

/** "5 Mar 2026, 3:30 PM": the activity timeline and the notes. */
export function formatCustomerWhen(date: Date, locale: Locale): string {
  const day = date.toLocaleDateString(tag(locale, "en-GB"), { day: "numeric", month: "short", year: "numeric" });
  const time = date.toLocaleTimeString(tag(locale, "en-US"), { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}
