import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { DEFAULT_TIME_ZONE, dateOnly, instant } from "@/lib/time/timezone";

// English keeps the day the customers pages always had (en-GB, day first); other languages use their Indian variant. Times use the Indian variant in every language ("3:30 pm", like every other page).
const tag = (locale: Locale, english: string) => (locale === "en" ? english : intlLocale(locale));

/** "05 Mar 2026" for a moment (created, last active), on the kitchen's day; "—" when there is no date. */
export function formatCustomerDay(date: Date | null, locale: Locale, timeZone: string = DEFAULT_TIME_ZONE): string {
  return date ? instant(date, timeZone, tag(locale, "en-GB"), { day: "2-digit", month: "short", year: "numeric" }) : "—";
}

/** The same "05 Mar 2026" for a calendar day (an event date), which never moves a day. */
export const formatCustomerEventDay = (date: Date | null, locale: Locale): string =>
  date ? dateOnly(date, tag(locale, "en-GB"), { day: "2-digit", month: "short", year: "numeric" }) : "—";

/** "5 Mar 2026, 3:30 pm": the activity timeline and the notes, in the kitchen's zone. */
export function formatCustomerWhen(date: Date, locale: Locale, timeZone: string = DEFAULT_TIME_ZONE): string {
  const day = instant(date, timeZone, tag(locale, "en-GB"), { day: "numeric", month: "short", year: "numeric" });
  const time = instant(date, timeZone, intlLocale(locale), { hour: "numeric", minute: "2-digit" });
  return `${day}, ${time}`;
}
