import type { Locale } from "@platterly/messages";

/** The `Intl` locale for a Caterly language: always the Indian variant (Indian digit grouping, ₹, local month and day names). */
export const intlLocale = (locale: Locale): string => `${locale}-IN`;

/** Numbers and money: lakh grouping (₹1,25,000) and Latin digits in every language; CLDR's kn-IN would give ₹125,000 (Sharath, 2026-12-02). */
export const NUMBER_LOCALE = "en-IN";
