import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import { formatInr } from "@/lib/format-currency";
import { formatAmount, formatAmountExact } from "@/modules/orders/order-card";

// Worldwide step 0: the catering app's rupee formatters, locked exactly as they print today in every language (the storefront's follows the language,
// the order list's is the same in all). The worldwide money helper must reproduce these for India.
const AMOUNTS = [0, 7.5, 999, 60000, 121558.14, 1234567.891];
const LOCALES: Locale[] = ["en", "hi", "ta", "te", "kn", "ml"];

describe("India lock: catering money formatters", () => {
  it("print exactly today's output", () => {
    expect({
      formatAmount: AMOUNTS.map(formatAmount),
      formatAmountExact: AMOUNTS.map(formatAmountExact),
      formatInr: Object.fromEntries(LOCALES.map((locale) => [locale, AMOUNTS.map((n) => formatInr(n, locale))])),
    }).toMatchSnapshot();
  });
});
