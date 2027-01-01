import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getDashboard } from "@/modules/dashboard/dashboard";
import { PLATFORM_REPORTS, platformReport, type ReportContext } from "../platform-reports";
import { loadSaasReport } from "../saas-report";

/**
 * W10: Ops reports and the dashboard count every payment in rupees. One product mixes a rupee payment with a dollar one
 * (Razorpay settled ₹2,436) and a pound one whose rupee amount is missing; another has rupee payments only, and its answers
 * are pinned to what they were before W10 (the snapshot was written on the code before the change).
 */
const MIX = "inrmix";
const INDIA = "inronly";
const now = new Date("2026-10-15T10:00:00Z");
const DAY = 86_400_000;
const at = (daysAgo: number) => new Date(now.getTime() - daysAgo * DAY);
const mix: ReportContext = { range: { from: null, to: null }, productKey: MIX, now };
const india: ReportContext = { range: { from: null, to: null }, productKey: INDIA, now };
const bizId = (n: number) => `biz_${String(n).repeat(32)}`;
const ids = [4, 5, 6, 7, 8].map(bizId);

async function clean() {
  await prisma.notification.deleteMany({ where: { productKey: { in: [MIX, INDIA] } } });
  await prisma.subscriptionPayment.deleteMany({ where: { productKey: { in: [MIX, INDIA] } } });
  await prisma.subscription.deleteMany({ where: { productKey: { in: [MIX, INDIA] } } });
  await prisma.business.deleteMany({ where: { id: { in: ids } } });
  await prisma.plan.deleteMany({ where: { productKey: { in: [MIX, INDIA] } } });
  await prisma.product.deleteMany({ where: { key: { in: [MIX, INDIA] } } });
}

const snapshot = (kind: string, lines: { label: string; amount: number }[]) => ({ seller: {}, buyer: { name: "B", gstin: null }, gst: { kind, lines }, highlights: [] });
const intra = snapshot("INTRA", [{ label: "CGST (9%)", amount: 89.91 }, { label: "SGST (9%)", amount: 89.91 }]);
const none = snapshot("NONE", [{ label: "Tax (0%)", amount: 0 }]);

beforeAll(async () => {
  await clean();
  for (const key of [MIX, INDIA]) await prisma.product.create({ data: { key, name: key, baseUrl: "http://127.0.0.1:1", outboundSecret: "x", inboundSecret: "x" } });
  const mixPlan = await prisma.plan.create({ data: { productKey: MIX, code: "pro", name: "Pro", priceMonthly: 999 } });
  const indiaPlan = await prisma.plan.create({ data: { productKey: INDIA, code: "pro", name: "Pro", priceMonthly: 999 } });
  for (const [i, id] of ids.entries()) await prisma.business.create({ data: { id, name: `INR Rep ${i}`, createdAt: at(90), countryCode: ["IN", "US", "GB", "IN", "IN"][i], products: { create: { productKey: i < 3 ? MIX : INDIA } } } });
  const pay = (n: number, businessId: string, productKey: string, planId: string, money: { currency: string; amount: number; gstAmount: number; total: number; inrTotal: number | null }, snap: object, paidDaysAgo = 5, status: "PAID" | "FAILED" = "PAID") =>
    prisma.subscriptionPayment.create({ data: { id: `pay_${String(n).repeat(32)}`, businessId, productKey, planId, interval: "MONTHLY", gstPercent: money.gstAmount ? 18 : 0, ...money, status, ...(status === "PAID" ? { paidAt: at(paidDaysAgo), periodStart: at(paidDaysAgo), periodEnd: new Date(at(paidDaysAgo).getTime() + 30 * DAY), invoiceNumber: `INR-${n}`, invoiceSnapshot: snap } : { createdAt: at(paidDaysAgo) }) } });
  const rupees = { currency: "INR", amount: 999, gstAmount: 179.82, total: 1178.82, inrTotal: 1178.82 };
  await pay(1, ids[0], MIX, mixPlan.id, rupees, intra);
  await pay(2, ids[1], MIX, mixPlan.id, { currency: "USD", amount: 29, gstAmount: 0, total: 29, inrTotal: 2436 }, none);
  await pay(3, ids[2], MIX, mixPlan.id, { currency: "GBP", amount: 24, gstAmount: 0, total: 24, inrTotal: null }, none);
  await pay(4, ids[1], MIX, mixPlan.id, { currency: "USD", amount: 29, gstAmount: 0, total: 29, inrTotal: null }, none, 3, "FAILED");
  await pay(5, ids[3], INDIA, indiaPlan.id, rupees, intra, 50);
  await pay(6, ids[3], INDIA, indiaPlan.id, rupees, intra, 20);
  await pay(7, ids[4], INDIA, indiaPlan.id, { ...rupees, amount: 4999, gstAmount: 899.82, total: 5898.82, inrTotal: 5898.82 }, intra, 10);
  await pay(8, ids[4], INDIA, indiaPlan.id, rupees, intra, 2, "FAILED");
});
afterAll(clean);

type Doc = Awaited<ReturnType<(typeof PLATFORM_REPORTS)[number]["build"]>>;
const tile = (doc: Doc, label: string) => doc.blocks.flatMap((b) => (b.type === "tiles" ? b.tiles : [])).find((t) => t.label === label)?.value;
const text = (doc: Doc) => JSON.stringify(doc.blocks);

describe("W10: reports count every payment in rupees", () => {
  it("revenue is rupees + settled dollars, the missing pound payment counts 0 and is named", async () => {
    const trend = await platformReport("revenue-trend")!.build(mix);
    expect(tile(trend, "MRR today")).toBe("₹3,435.00");
    expect(tile(trend, "Collected in the period")).toBe("₹3,435.00");
    expect(text(trend)).toContain("1 payment without a rupee amount");
    expect((await loadSaasReport(mix.range, MIX, now)).mrr).toBe(3435);
    const top = await platformReport("top-businesses")!.build(mix);
    expect((top.blocks[0] as { rows: string[][] }).rows.map((r) => [r[0], r[3]])).toStrictEqual([["INR Rep 1", "₹2,436.00"], ["INR Rep 0", "₹999.00"], ["INR Rep 2", "₹0.00"]]);
  });

  it("the GST report takes the dollar invoice at its rupee value with no GST", async () => {
    const gst = await platformReport("gst")!.build(mix);
    expect([tile(gst, "Invoices"), tile(gst, "Taxable value"), tile(gst, "CGST + SGST")]).toStrictEqual(["3", "₹3,435.00", "₹179.82"]);
    expect(text(gst)).toContain("1 payment without a rupee amount");
  });

  it("a failed dollar payment is shown in dollars", async () => {
    const failed = await platformReport("failed-payments")!.build(mix);
    const rows = failed.blocks.flatMap((b) => (b.type === "table" ? b.rows : []));
    expect(rows.map((r) => r[3])).toStrictEqual(["$29.00"]);
  });

  it("the dashboard's MRR is in rupees and it names the missing rupee amount", async () => {
    const d = await getDashboard(now, MIX, 30);
    expect(d.kpis.find((k) => k.key === "mrr")!.display).toBe("₹3,435");
    expect(d.attention.map((a) => a.title)).toContain("1 payment without a rupee amount");
  });

  it("rupee-only data gives exactly the answers it gave before W10", async () => {
    const docs: Record<string, Doc> = {};
    for (const r of PLATFORM_REPORTS.filter((r) => r.scoped)) docs[r.key] = await r.build(india);
    expect(docs).toMatchSnapshot();
    const d = await getDashboard(now, INDIA, 30);
    expect({ kpis: d.kpis, mrr: d.mrr, growth: d.growth, attention: d.attention, products: d.products }).toMatchSnapshot();
  });
});
