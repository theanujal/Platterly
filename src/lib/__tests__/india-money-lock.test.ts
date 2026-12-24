import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import { money } from "@platterly/contract/money";

// Worldwide step 0: the catering app's rupee output, locked in every language. W4 moved it to the one money helper; the snapshot keys keep the old
// formatter names. The storefront now groups the Indian way in every language (W4 decision 3), so only its kn and ml rows changed.
const AMOUNTS = [0, 7.5, 999, 60000, 121558.14, 1234567.891];
const LOCALES: Locale[] = ["en", "hi", "ta", "te", "kn", "ml"];

describe("India lock: catering money formatters", () => {
  it("print exactly today's output", () => {
    expect({
      formatAmount: AMOUNTS.map((n) => money(n, "INR", "en-IN", "auto")),
      formatAmountExact: AMOUNTS.map((n) => money(n, "INR", "en-IN")),
      formatInr: Object.fromEntries(LOCALES.map((locale) => [locale, AMOUNTS.map((n) => money(n, "INR", "en-IN"))])),
    }).toMatchSnapshot();
  });
});
