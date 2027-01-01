// W9 Task 1: a plan's prices abroad (plan_price) and the currency on payments. India's answer must not change by a byte.
// Plan: sharat-docs/plans/2027-01-02-worldwide-w9-w10-plans-per-currency.md, Task 1.
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { registerProduct } from "@/modules/registry/products";
import { createPlan } from "@/modules/plans/plans";
import { listSellablePlans } from "../billing";

const KEY = "w9prices";

async function clean() {
  await prisma.razorpayPlan.deleteMany({ where: { plan: { productKey: KEY } } });
  await prisma.planPrice.deleteMany({ where: { plan: { productKey: KEY } } });
  await prisma.plan.deleteMany({ where: { productKey: KEY } });
  await prisma.product.deleteMany({ where: { key: KEY } });
}

async function seed() {
  await registerProduct({ key: KEY, name: "W9 Prices", baseUrl: "https://x.example", actorUserId: null });
  await prisma.product.update({ where: { key: KEY }, data: { manifest: { contract: 1, productKey: KEY, name: "W9 Prices", version: "1", baseUrl: "https://x.example", entitlements: [], trial: { days: 7, entitlements: {} } } } });
  const basic = await createPlan({ productKey: KEY, code: "basic", name: "Basic", isTrial: false, priceMonthly: 999, priceAnnual: 9990, gstPercent: 18, highlights: ["A"], entitlements: {} }, null);
  await prisma.planPrice.create({ data: { planId: basic.id, currency: "USD", priceMonthly: 29, priceAnnual: 290 } });
  await prisma.planPrice.create({ data: { planId: basic.id, currency: "GBP", priceMonthly: 24, priceAnnual: null } });
  return basic;
}

beforeEach(async () => {
  await clean();
});
afterEach(clean);
afterAll(clean);

describe("listSellablePlans per currency", () => {
  it("gives India exactly today's answer, with no currency or prices field", async () => {
    const basic = await seed();
    const india = await listSellablePlans(KEY);
    expect(JSON.stringify(india)).toBe(
      JSON.stringify([
        {
          id: basic.id,
          code: "basic",
          name: "Basic",
          description: null,
          highlights: ["A"],
          monthly: { amount: 999, gstPercent: 18, gstAmount: 179.82, total: 1178.82 },
          annual: { amount: 9990, gstPercent: 18, gstAmount: 1798.2, total: 11788.2 },
        },
      ]),
    );
    expect(await listSellablePlans(KEY, "INR")).toStrictEqual(india);
  });

  it("prices a plan abroad from its price row at 0% tax", async () => {
    await seed();
    const [usd] = await listSellablePlans(KEY, "USD");
    expect(usd.monthly).toStrictEqual({ amount: 29, gstPercent: 0, gstAmount: 0, total: 29, currency: "USD" });
    expect(usd.annual).toStrictEqual({ amount: 290, gstPercent: 0, gstAmount: 0, total: 290, currency: "USD" });
    const [gbp] = await listSellablePlans(KEY, "GBP");
    expect(gbp.monthly.total).toBe(24);
    expect(gbp.annual).toBeNull();
  });

  it("does not sell a plan in a currency it has no price for", async () => {
    await seed();
    expect(await listSellablePlans(KEY, "CAD")).toStrictEqual([]);
  });
});

describe("the plan_price table", () => {
  it("holds one row per plan and currency", async () => {
    const basic = await seed();
    await expect(prisma.planPrice.create({ data: { planId: basic.id, currency: "USD", priceMonthly: 30 } })).rejects.toThrow();
  });

  it("keeps a Razorpay plan per currency: the same amount in INR and USD are two rows", async () => {
    const basic = await seed();
    await prisma.razorpayPlan.create({ data: { planId: basic.id, amountPaise: 2900, razorpayPlanId: "plan_w9_inr" } });
    await prisma.razorpayPlan.create({ data: { planId: basic.id, currency: "USD", amountPaise: 2900, razorpayPlanId: "plan_w9_usd" } });
    const rows = await prisma.razorpayPlan.findMany({ where: { planId: basic.id }, orderBy: { currency: "asc" } });
    expect(rows.map((r) => r.currency)).toStrictEqual(["INR", "USD"]);
  });
});
