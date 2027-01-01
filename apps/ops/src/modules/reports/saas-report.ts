import "server-only";
import { prisma } from "@/lib/db";
import type { InvoiceSnapshot } from "@/modules/billing/math";
import { computeSaas, monthKeyIst, monthLabelOf, type SaasTrial } from "./saas-math";

/**
 * Every paid plan payment, in rupees (W10). Reports and the dashboard read payments only through here (a guard test holds
 * them to it). A rupee payment is as stored. Abroad, `amount` and `total` are Razorpay's settled rupees with no GST (there
 * is none abroad); a payment whose rupee amount is still missing counts 0 and has `inrMissing`. `localTotal` is what the buyer paid, in `currency`.
 */
export async function loadPaidPayments(productKey?: string) {
  const rows = await prisma.subscriptionPayment.findMany({
    where: { ...(productKey ? { productKey } : {}), status: "PAID", paidAt: { not: null } },
    select: { id: true, businessId: true, productKey: true, planId: true, plan: { select: { name: true } }, interval: true, currency: true, amount: true, gstAmount: true, total: true, inrTotal: true, paidAt: true, periodStart: true, periodEnd: true, invoiceNumber: true, invoiceSnapshot: true, business: { select: { name: true } } },
  });
  return rows.map((p) => {
    const rupees = p.currency === "INR" ? null : Number(p.inrTotal ?? 0);
    return {
      id: p.id, businessId: p.businessId, productKey: p.productKey, planId: p.planId, planName: p.plan.name, interval: p.interval,
      amount: rupees ?? Number(p.amount), gstAmount: rupees === null ? Number(p.gstAmount) : 0, total: rupees ?? Number(p.total),
      currency: p.currency, localTotal: Number(p.total), inrMissing: rupees !== null && p.inrTotal === null,
      paidAt: p.paidAt!, periodStart: p.periodStart, periodEnd: p.periodEnd, invoiceNumber: p.invoiceNumber, snapshot: (p.invoiceSnapshot as unknown as InvoiceSnapshot | null) ?? null, businessName: p.business.name,
    };
  });
}
export type PaidPayment = Awaited<ReturnType<typeof loadPaidPayments>>[number];

/** How many payments reports count as ₹0 because Razorpay has not given their rupee amount, said the same way everywhere. */
export function missingRupees(payments: { inrMissing: boolean }[]): string | null {
  const n = payments.filter((p) => p.inrMissing).length;
  return n === 0 ? null : `${n} ${n === 1 ? "payment" : "payments"} without a rupee amount`;
}

/** Failed plan payments, newest first, each in its own currency (a failed payment was never settled, so it has no rupee value). */
export const loadFailedPayments = (productKey?: string) =>
  prisma.subscriptionPayment.findMany({
    where: { ...(productKey ? { productKey } : {}), status: "FAILED" },
    orderBy: { createdAt: "desc" },
    select: { id: true, businessId: true, currency: true, total: true, createdAt: true, plan: { select: { name: true } }, business: { select: { name: true } } },
  });

/**
 * What the Subscriptions report is built from, read from ops's own tables (payments, subscriptions): every paid payment, every
 * trial and the failed payments in the period, for one product or all of them. The figures come from `saas-math.ts`.
 */
export async function loadSaasReport(range: { from: Date | null; to: Date | null }, productKey?: string, now: Date = new Date()) {
  const where = productKey ? { productKey } : {};
  const created = range.from || range.to ? { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lt: new Date(range.to.getTime() + 86_400_000) } : {}) } : undefined;
  const [payments, trialRows, failedPayments] = await Promise.all([
    loadPaidPayments(productKey),
    prisma.subscription.findMany({ where: { ...where, plan: { isTrial: true } }, select: { businessId: true, startDate: true, trialEndsAt: true } }),
    prisma.subscriptionPayment.count({ where: { ...where, status: "FAILED", ...(created ? { createdAt: created } : {}) } }),
  ]);
  const trials: SaasTrial[] = trialRows;
  return { ...computeSaas({ payments, trials, failedPayments, period: range, now }), missingRupees: missingRupees(payments) };
}

/** New businesses by month (India time) and in total, from ops's directory. */
export async function loadSignupsByMonth(range: { from: Date | null; to: Date | null }, productKey?: string) {
  const link = productKey ? { products: { some: { productKey } } } : {};
  const created = range.from || range.to ? { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lt: new Date(range.to.getTime() + 86_400_000) } : {}) } : undefined;
  const [rows, total] = await Promise.all([prisma.business.findMany({ where: { ...link, ...(created ? { createdAt: created } : {}) }, select: { createdAt: true } }), prisma.business.count({ where: link })]);
  const months = new Map<string, number>();
  for (const { createdAt } of rows) months.set(monthKeyIst(createdAt), (months.get(monthKeyIst(createdAt)) ?? 0) + 1);
  return { total, inRange: rows.length, byMonth: [...months.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, label: monthLabelOf(month), count })) };
}
