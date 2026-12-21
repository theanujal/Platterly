// Client-safe formatting shared by the invoice pages, dialogs and lists, and by every other page that shows rupees.
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

export const inr = (n: unknown) => `₹${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** Without thousands separators: "₹1234.50". */
export const inrPlain = (n: number) => `₹${n.toFixed(2)}`;
/** Up to two decimals, none when whole: "₹1,234.5". */
export const inrUpTo2 = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
/** For PDFs: the standard PDF font has no rupee glyph, so INR is written "Rs.". */
export const inrPdf = (n: unknown) => `Rs. ${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const percent = (n: number | null) => (n === null ? "—" : `${n.toLocaleString("en-IN", { maximumFractionDigits: 1 })}%`);
/** India's date. A picked date is stored at UTC midnight, which is 05:30 the same day here. English (or no locale) is the en-IN call as before. */
export const longDate = (d: Date, locale?: Locale) =>
  d.toLocaleDateString(intlLocale(locale ?? "en"), { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
