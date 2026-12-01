import type { Locale } from "@platterly/messages";

/** The `Intl` locale for a Caterly language: always the Indian variant (Indian digit grouping, ₹, local month and day names). */
export const intlLocale = (locale: Locale): string => `${locale}-IN`;
