import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { DEFAULT_TIME_ZONE, instant } from "@/lib/time/timezone";

/** The queue's moments ("5 Mar 2026" in English, last updated) on the kitchen's day, in the person's language. */
export function formatQueueDate(date: Date, locale: Locale, timeZone: string = DEFAULT_TIME_ZONE) {
  return instant(date, timeZone, intlLocale(locale));
}
