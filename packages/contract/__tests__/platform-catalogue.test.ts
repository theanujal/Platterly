// W9 Task 1: the plan currency of each country, and the catalogue's optional `prices` list.
// Plan: sharat-docs/plans/2027-01-02-worldwide-w9-w10-plans-per-currency.md, Task 1.
import { describe, expect, it } from "vitest";
import { FOREIGN_PLAN_CURRENCIES, planCurrencyOf } from "../src/money";
import { parsePlatformPlanCatalogue } from "../src/platform";

describe("planCurrencyOf", () => {
  it("maps each country to its currency, and anything else to rupees", () => {
    expect(planCurrencyOf("US")).toBe("USD");
    expect(planCurrencyOf("GB")).toBe("GBP");
    expect(planCurrencyOf("CA")).toBe("CAD");
    expect(planCurrencyOf("AU")).toBe("AUD");
    expect(planCurrencyOf("IN")).toBe("INR");
    expect(planCurrencyOf(null)).toBe("INR");
    expect(planCurrencyOf(undefined)).toBe("INR");
    expect(planCurrencyOf("FR")).toBe("INR");
  });

  it("lists the four foreign plan currencies, never INR", () => {
    expect([...FOREIGN_PLAN_CURRENCIES]).toStrictEqual(["USD", "GBP", "CAD", "AUD"]);
  });
});

const india = { amount: 999, gstPercent: 18, gstAmount: 179.82, total: 1178.82 };
const plan = (extra: Record<string, unknown> = {}) => ({ id: "plan_1", code: "basic", name: "Basic", description: null, highlights: [], monthly: india, annual: null, ...extra });
const catalogue = (p: Record<string, unknown>) => ({ generatedAt: "2027-01-02T00:00:00.000Z", products: [{ productKey: "catering", name: "Caterly", plans: [p] }] });
const usd = { currency: "USD", monthly: { amount: 29, gstPercent: 0, gstAmount: 0, total: 29, currency: "USD" }, annual: null };

describe("parsePlatformPlanCatalogue and prices abroad", () => {
  it("gives today's plan object when there is no prices list", () => {
    const parsed = parsePlatformPlanCatalogue(catalogue(plan()));
    expect(parsed.ok && parsed.value.products[0].plans[0]).toStrictEqual(plan());
  });

  it("keeps a valid prices list", () => {
    const parsed = parsePlatformPlanCatalogue(catalogue(plan({ prices: [usd] })));
    expect(parsed.ok && parsed.value.products[0].plans[0].prices).toStrictEqual([usd]);
  });

  it("refuses a prices row in rupees or an unknown currency", () => {
    expect(parsePlatformPlanCatalogue(catalogue(plan({ prices: [{ ...usd, currency: "INR" }] }))).ok).toBe(false);
    expect(parsePlatformPlanCatalogue(catalogue(plan({ prices: [{ ...usd, currency: "BTC" }] }))).ok).toBe(false);
  });
});
