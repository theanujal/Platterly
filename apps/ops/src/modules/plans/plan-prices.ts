import "server-only";
import { FOREIGN_PLAN_CURRENCIES, type ForeignPlanCurrency } from "@platterly/contract";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { PlanError } from "./plans";

/**
 * A plan's prices abroad (worldwide W9): one optional row per currency (USD, GBP, CAD, AUD), before tax, tax 0%. India's price stays on
 * the plan itself. An empty monthly price means the plan is not sold in that country. A price change makes a new Razorpay plan at the
 * next monthly checkout; businesses already paying keep their price until they change plan (as in India).
 * Plan: sharat-docs/plans/2027-01-02-worldwide-w9-w10-plans-per-currency.md, Task 2.
 */
export interface PlanPriceRow {
  currency: ForeignPlanCurrency;
  priceMonthly: number | null;
  priceAnnual: number | null;
}

// At most 2 decimals, allowing for floating point (19.99 * 100 is 1998.9999999999998).
const goodPrice = (value: number) => Number.isFinite(value) && value > 0 && value < 1_000_000 && Math.abs(Math.round(value * 100) - value * 100) < 1e-6;

/** Throws a PlanError for the first wrong row. Runs before the plan itself is saved, so a wrong price saves nothing. */
export function checkPlanPrices(rows: PlanPriceRow[], plan: { isTrial: boolean }): void {
  const seen = new Set<string>();
  for (const row of rows) {
    if (!(FOREIGN_PLAN_CURRENCIES as readonly string[]).includes(row.currency)) throw new PlanError("Prices abroad are in USD, GBP, CAD or AUD.");
    if (seen.has(row.currency)) throw new PlanError(`${row.currency} is listed twice.`);
    seen.add(row.currency);
    if (row.priceMonthly === null && row.priceAnnual === null) continue;
    if (plan.isTrial) throw new PlanError("A trial has no price.");
    if (row.priceMonthly === null) throw new PlanError(`${row.currency}: set a monthly price first.`);
    for (const [label, value] of [["monthly", row.priceMonthly], ["yearly", row.priceAnnual]] as const) {
      if (value !== null && !goodPrice(value)) throw new PlanError(`${row.currency} ${label} price must be more than 0 and under 1,000,000, with at most 2 decimals.`);
    }
  }
}

export async function listPlanPrices(planId: string): Promise<PlanPriceRow[]> {
  const rows = await prisma.planPrice.findMany({ where: { planId } });
  const order = (c: string) => (FOREIGN_PLAN_CURRENCIES as readonly string[]).indexOf(c);
  return rows
    .sort((a, b) => order(a.currency) - order(b.currency))
    .map((r) => ({ currency: r.currency as ForeignPlanCurrency, priceMonthly: Number(r.priceMonthly), priceAnnual: r.priceAnnual === null ? null : Number(r.priceAnnual) }));
}

/** The plan form's "Prices abroad" lines: all four currencies in order, as text, empty when not sold there. Null plan id = a new plan. */
export async function pricesAbroadValues(planId: string | null): Promise<{ currency: ForeignPlanCurrency; monthly: string; annual: string }[]> {
  const saved = planId ? await listPlanPrices(planId) : [];
  return FOREIGN_PLAN_CURRENCIES.map((currency) => {
    const row = saved.find((r) => r.currency === currency);
    return { currency, monthly: row ? String(row.priceMonthly) : "", annual: row?.priceAnnual == null ? "" : String(row.priceAnnual) };
  });
}

/** Saves the given currencies (a currency left out of `rows` is not touched) and writes one audit row per currency that changed. */
export async function savePlanPrices(planId: string, rows: PlanPriceRow[], actorUserId: string | null): Promise<void> {
  const plan = await prisma.plan.findUnique({ where: { id: planId }, select: { isTrial: true } });
  if (!plan) throw new PlanError("Plan not found.");
  checkPlanPrices(rows, plan);
  const before = new Map((await listPlanPrices(planId)).map((r) => [r.currency, r]));
  for (const row of rows) {
    const old = before.get(row.currency);
    if (row.priceMonthly === null) {
      if (!old) continue;
      await prisma.planPrice.delete({ where: { planId_currency: { planId, currency: row.currency } } });
      await audit({ actorUserId, action: "plan.price_removed", subject: planId, detail: { currency: row.currency } });
      continue;
    }
    if (old && old.priceMonthly === row.priceMonthly && old.priceAnnual === row.priceAnnual) continue;
    const values = { priceMonthly: row.priceMonthly, priceAnnual: row.priceAnnual };
    await prisma.planPrice.upsert({ where: { planId_currency: { planId, currency: row.currency } }, create: { planId, currency: row.currency, ...values }, update: values });
    await audit({ actorUserId, action: "plan.price_set", subject: planId, detail: { currency: row.currency, ...values } });
  }
}
