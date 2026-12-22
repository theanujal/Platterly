// Client-safe formatting shared by the invoice pages, dialogs and lists, and by every other page that shows rupees.
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { DEFAULT_TIME_ZONE, dateOnly, instant } from "@/lib/time/timezone";

export const inr = (n: unknown) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Without thousands separators: "₹1234.50". */
export const inrPlain = (n: number) => `₹${n.toFixed(2)}`;
/** Up to two decimals, none when whole: "₹1,234.5". */
export const inrUpTo2 = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
/** For PDFs: the standard PDF font has no rupee glyph, so INR is written "Rs.". */
export const inrPdf = (n: unknown) => `Rs. ${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const percent = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%`);
/**
 * A date that is either a picked day (UTC midnight) or a real moment (an online payment, an invoice issued now): a picked day stays that day in
 * every zone, a moment reads as the kitchen's day (W3). English (or no locale) is the en-IN call as before.
 * shortcut: a moment at exactly 00:00:00.000 UTC reads as a picked day (05:30 in India, the same day); store picked days apart if that ever matters.
 */
export const longDay = (d: Date, timeZone: string, locale?: Locale) =>
  d.getTime() % 86_400_000 === 0 ? dateOnly(d, intlLocale(locale ?? "en")) : instant(d, timeZone, intlLocale(locale ?? "en"));

/** `longDay` on India's day, as it always read (#120; the India lock pins it). Calendar days print the same in every zone. */
export const longDate = (d: Date, locale?: Locale) => longDay(d, DEFAULT_TIME_ZONE, locale);
