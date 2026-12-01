import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";

// Client-safe INR formatter for the customer-facing storefront. (The admin
// pages each keep their own copy; a later sweep can point them here.)
export function formatInr(amount: number, locale: Locale = "en"): string {
  return new Intl.NumberFormat(intlLocale(locale), { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount);
}
