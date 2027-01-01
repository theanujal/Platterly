// W9 Task 2: staff set a plan's prices abroad (USD, GBP, CAD, AUD). Empty monthly = not sold there.
// Plan: sharat-docs/plans/2027-01-02-worldwide-w9-w10-plans-per-currency.md, Task 2.
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { PlanError, createPlan, type PlanInput } from "../plans";
import { checkPlanPrices, listPlanPrices, savePlanPrices, type PlanPriceRow } from "../plan-prices";
import { ensureCateringProduct } from "./catering-product";

const CODES = ["w9price-paid", "w9price-trial"];
const input = (code: string, over: Partial<PlanInput> = {}): PlanInput => ({ productKey: "catering", code, name: `W9 ${code}`, description: "d", isTrial: false, priceMonthly: 999, priceAnnual: 9990, gstPercent: 18, highlights: ["One"], entitlements: {}, ...over });
const row = (currency: PlanPriceRow["currency"], priceMonthly: number | null, priceAnnual: number | null = null): PlanPriceRow => ({ currency, priceMonthly, priceAnnual });

let releaseProduct: () => Promise<void>;
async function removePlans() {
  const rows = await prisma.plan.findMany({ where: { code: { in: CODES } }, select: { id: true } });
  await prisma.auditLog.deleteMany({ where: { subject: { in: rows.map((r) => r.id) } } });
  await prisma.plan.deleteMany({ where: { code: { in: CODES } } });
}
const priceAudits = async (planId: string) => (await prisma.auditLog.findMany({ where: { subject: planId, action: { startsWith: "plan.price" } }, orderBy: { createdAt: "asc" } })).map((a) => a.action);

beforeAll(async () => {
  releaseProduct = await ensureCateringProduct();
  await removePlans();
});
afterEach(removePlans);
afterAll(async () => {
  await removePlans();
  await releaseProduct();
});

describe("savePlanPrices", () => {
  it("saves a price abroad and reads it back", async () => {
    const plan = await createPlan(input("w9price-paid"), null);
    await savePlanPrices(plan.id, [row("USD", 29, 290)], null);
    expect(await listPlanPrices(plan.id)).toStrictEqual([{ currency: "USD", priceMonthly: 29, priceAnnual: 290 }]);
  });

  it("removes a currency when its monthly price is cleared", async () => {
    const plan = await createPlan(input("w9price-paid"), null);
    await savePlanPrices(plan.id, [row("USD", 29, 290), row("GBP", 24)], null);
    await savePlanPrices(plan.id, [row("USD", null, null), row("GBP", 24)], null);
    expect(await listPlanPrices(plan.id)).toStrictEqual([{ currency: "GBP", priceMonthly: 24, priceAnnual: null }]);
  });

  it("writes one audit row per changed currency, none for an unchanged one", async () => {
    const plan = await createPlan(input("w9price-paid"), null);
    await savePlanPrices(plan.id, [row("USD", 29, 290), row("GBP", 24), row("CAD", null), row("AUD", null)], null);
    await savePlanPrices(plan.id, [row("USD", 29, 290), row("GBP", null), row("CAD", null), row("AUD", null)], null);
    expect(await priceAudits(plan.id)).toStrictEqual(["plan.price_set", "plan.price_set", "plan.price_removed"]);
  });

  it("refuses a trial plan", async () => {
    const plan = await createPlan(input("w9price-trial", { isTrial: true, trialDurationDays: 7, priceMonthly: null, priceAnnual: null }), null);
    await expect(savePlanPrices(plan.id, [row("USD", 29)], null)).rejects.toThrow(new PlanError("A trial has no price."));
  });

  it("lets a trial plan save with every price empty", async () => {
    const plan = await createPlan(input("w9price-trial", { isTrial: true, trialDurationDays: 7, priceMonthly: null, priceAnnual: null }), null);
    await savePlanPrices(plan.id, [row("USD", null), row("GBP", null), row("CAD", null), row("AUD", null)], null);
    expect(await listPlanPrices(plan.id)).toStrictEqual([]);
  });
});

describe("checkPlanPrices", () => {
  const ok = { isTrial: false };
  it("refuses a yearly price without a monthly one", () => {
    expect(() => checkPlanPrices([row("USD", null, 290)], ok)).toThrow(new PlanError("USD: set a monthly price first."));
  });
  it("refuses 0, a negative, three decimals, a million and not-a-number", () => {
    for (const bad of [0, -1, 29.999, 1_000_000, Number.NaN]) {
      expect(() => checkPlanPrices([row("GBP", bad)], ok)).toThrow(new PlanError("GBP monthly price must be more than 0 and under 1,000,000, with at most 2 decimals."));
    }
    expect(() => checkPlanPrices([row("CAD", 30, 0.001)], ok)).toThrow(new PlanError("CAD yearly price must be more than 0 and under 1,000,000, with at most 2 decimals."));
  });
  it("refuses rupees, any other currency, and a currency twice", () => {
    expect(() => checkPlanPrices([{ currency: "INR" as PlanPriceRow["currency"], priceMonthly: 10, priceAnnual: null }], ok)).toThrow(new PlanError("Prices abroad are in USD, GBP, CAD or AUD."));
    expect(() => checkPlanPrices([{ currency: "BTC" as PlanPriceRow["currency"], priceMonthly: 10, priceAnnual: null }], ok)).toThrow(new PlanError("Prices abroad are in USD, GBP, CAD or AUD."));
    expect(() => checkPlanPrices([row("USD", 29), row("USD", 30)], ok)).toThrow(new PlanError("USD is listed twice."));
  });
  it("accepts two decimals", () => {
    expect(() => checkPlanPrices([row("AUD", 49.99, 499.5)], ok)).not.toThrow();
    // 19.99 * 100 and 0.07 * 100 are not whole numbers in floating point; they are still two-decimal prices.
    for (const fine of [19.99, 0.07, 1.1, 999999.99]) expect(() => checkPlanPrices([row("USD", fine)], ok)).not.toThrow();
  });
});
