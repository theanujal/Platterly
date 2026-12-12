import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

/** The queue's dates ("5 Mar 2026" in English), in the person's language. */
export function formatQueueDate(date: Date, locale: Locale) {
  return date.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric" });
}
