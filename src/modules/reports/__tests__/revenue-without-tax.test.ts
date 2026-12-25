import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { getDashboardSnapshot } from "@/app/(app)/dashboard/_data";
import { FinanceView } from "@/components/reports/more-report-views";
import { prisma } from "@/lib/db";
import { setSetting } from "@/lib/settings/settings";
import { TIME_ZONE_SETTING_KEY } from "@/lib/time/timezone";
import { createCustomer } from "@/modules/customers/customer";
import { getOrderProfitability, listProfitability } from "@/modules/expenses/expense";
import { generateInvoiceFromOrder } from "@/modules/invoices/invoice";
import { createOrder } from "@/modules/orders/order";
import { saveGstSettings } from "@/modules/payments/payment-settings";
import { recordPayment } from "@/modules/payments/payment";
import { saveTaxSettings } from "@/modules/payments/tax-settings";
import { financeSheets } from "../export-sheets";
import { loadFinanceReport, loadMenuReport, loadStorefrontReport } from "../more-reports";
import { loadEventsReport, loadSalesReport } from "../reports";

// Worldwide W6, Task 6: tax on top is not revenue, and the Finance report's tax summary. Real database.

const orgIds: string[] = [];
const userIds: string[] = [];
const ALL = { from: null, to: null };
const DAY = new Date("2027-03-05");
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

afterEach(async () => {
  const where = { organizationId: { in: orgIds } };
  await prisma.auditLog.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.payment.deleteMany({ where });
  await prisma.invoice.deleteMany({ where });
  await prisma.order.deleteMany({ where });
  await prisma.quotation.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function kitchen(countryCode: "IN" | "US") {
  const org = await prisma.organization.create({
    data: { id: crypto.randomUUID(), name: "Revenue Test Kitchen", slug: `rtax-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode, currency: countryCode === "IN" ? "INR" : "USD" },
  });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  if (countryCode === "US") await saveTaxSettings(org.id, { number: "", lines: [{ name: "Sales tax", rate: 8.25 }] });
  else await saveGstSettings(org.id, { number: "29ABCDE1234F1Z5", showOnInvoices: true, type: "CGST_SGST", rate: 5 });
  const customer = await createCustomer(org.id, { name: "Asha Rao", phone: countryCode === "IN" ? "9876543210" : "+15125550188" }, actor.id);
  const order = async (price: number) => {
    const o = await createOrder(org.id, { customerId: customer.id, eventStartDate: DAY, eventEndDate: DAY, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: DAY, mealType: "DINNER", price }] } as never, actor.id);
    return o;
  };
  return { org, actor, customer, order };
}

/** An invoice in the given state, dated `at`. */
async function invoice(organizationId: string, orderId: string, status: "DRAFT" | "SENT" | "PARTIALLY_PAID" | "PAID" | "CANCELLED", at = "2026-12-10T18:00:00.000Z") {
  const { id } = await generateInvoiceFromOrder(organizationId, orderId);
  await prisma.invoice.update({ where: { id }, data: { status, issueDate: new Date(at) } });
}

async function everyRevenue(organizationId: string, orderId: string) {
  const scope = { organizationId };
  const [sales, events, menu, finance, storefront, listed, one, dashboard] = await Promise.all([
    loadSalesReport(scope, ALL), loadEventsReport(scope, ALL), loadMenuReport(scope, ALL), loadFinanceReport(scope, ALL), loadStorefrontReport(scope, ALL),
    listProfitability(organizationId), getOrderProfitability(organizationId, orderId), getDashboardSnapshot(organizationId),
  ]);
  return {
    sales: sales.revenue, months: sales.revenueByMonth[0].revenue, events: events.revenue, topEvent: events.topEvents[0].total, menu: menu.menuTypes[0]?.revenue, finance: finance.finance.revenue,
    channels: storefront.channels.reduce((s, c) => s + c.revenue, 0), profitability: listed[0].revenue, order: one.revenue, dashboard: dashboard.activity.reduce((s, d) => s + d.revenue, 0),
  };
}
const all = (n: number) => ({ sales: n, months: n, events: n, topEvent: n, menu: n, finance: n, channels: n, profitability: n, order: n, dashboard: n });

async function withMenu(organizationId: string, orderId: string) {
  const menu = await prisma.menu.create({ data: { organizationId, name: "Gold", menuType: "VEGETARIAN", pricePerPlate: 1 } });
  await prisma.mealPlanEntry.updateMany({ where: { orderId }, data: { menuId: menu.id } });
}

describe("revenue leaves the tax out (decision 3)", () => {
  it("US order of 1082.50: 1000 everywhere, and 1082.50 is still owed", async () => {
    const { org, order } = await kitchen("US");
    const o = await order(1000);
    await withMenu(org.id, o.id);
    expect(Number(o.total)).toBe(1082.5);
    expect(await everyRevenue(org.id, o.id)).toEqual(all(1000));
    expect((await loadFinanceReport({ organizationId: org.id }, ALL)).receivables.total).toBe(1082.5);
    const dashboard = await getDashboardSnapshot(org.id);
    expect([dashboard.outstandingBalance, dashboard.orderTabs.all.rows[0].total]).toEqual([1082.5, 1082.5]);
  });

  it("India: a new order of 1,05,000 counts 1,00,000; one from before W6 counts its whole total", async () => {
    const { org, order } = await kitchen("IN");
    const o = await order(100000);
    await withMenu(org.id, o.id);
    expect(Number(o.total)).toBe(105000);
    expect(await everyRevenue(org.id, o.id)).toEqual(all(100000));
    await prisma.order.update({ where: { id: o.id }, data: { taxExtra: false, taxLines: [], taxTotal: 0 } });
    expect(await everyRevenue(org.id, o.id)).toEqual(all(105000));
  });

  it("the quotation value leaves the tax out too", async () => {
    const { org, customer } = await kitchen("US");
    await prisma.quotation.create({ data: { organizationId: org.id, customerId: customer.id, eventStartDate: DAY, eventEndDate: DAY, status: "ACCEPTED", total: 1082.5, taxTotal: 82.5, taxExtra: true } });
    expect(await loadSalesReport({ organizationId: org.id }, ALL)).toMatchObject({ quotationValue: 1000, acceptedQuotationValue: 1000 });
  });
});

describe("the tax summary of the Finance report", () => {
  it("counts sent, part-paid and paid invoices; drafts, cancelled ones and receipts are left out", async () => {
    const { org, order } = await kitchen("US");
    const orders = await Promise.all([1000, 1000, 1000, 1000, 1000].map(order));
    for (const [i, status] of (["SENT", "PARTIALLY_PAID", "PAID", "DRAFT", "CANCELLED"] as const).entries()) await invoice(org.id, orders[i].id, status);
    await recordPayment({ organizationId: org.id, orderId: orders[0].id, amount: 100, method: "CASH", type: "ADVANCE" });
    expect(await prisma.invoice.count({ where: { organizationId: org.id, type: "RECEIPT" } })).toBe(1);
    expect((await loadFinanceReport({ organizationId: org.id }, ALL)).tax).toEqual({ rows: [{ location: null, name: "Sales tax", rate: 8.25, net: 3000, tax: 247.5, invoices: 3 }], totalTax: 247.5 });
  });

  it("follows the kitchen's own days, not India's or UTC's", async () => {
    const { org, order } = await kitchen("US");
    await setSetting(org.id, TIME_ZONE_SETTING_KEY, "America/Chicago");
    // 11 pm on 31 December in Chicago: already 1 January in UTC and in India.
    await invoice(org.id, (await order(1000)).id, "SENT", "2027-01-01T05:00:00.000Z");
    const total = async (from: string, to: string) => (await loadFinanceReport({ organizationId: org.id }, { from: day(from), to: day(to) })).tax?.totalTax;
    expect(await total("2026-12-01", "2026-12-31")).toBe(82.5);
    expect(await total("2027-01-01", "2027-01-31")).toBe(0);
  });

  it("is not there for India, nor for the report of all kitchens", async () => {
    const { org, order } = await kitchen("IN");
    await invoice(org.id, (await order(100000)).id, "SENT");
    expect((await loadFinanceReport({ organizationId: org.id }, ALL)).tax).toBeNull();
    expect((await loadFinanceReport({ all: true }, ALL)).tax).toBeNull();
  });

  it("the page and the export show it abroad, and stay as they are for India", async () => {
    const { org, order } = await kitchen("US");
    await invoice(org.id, (await order(1000)).id, "SENT");
    const r = await loadFinanceReport({ organizationId: org.id }, ALL);
    const page = (tax: typeof r.tax, km: { currency: "USD" | "INR"; locale: string }) => renderToStaticMarkup(h(FinanceView, { finance: r.finance, receivables: r.receivables, payables: r.payables, tax, km }));
    const us = page(r.tax, { currency: "USD", locale: "en-US" });
    for (const text of ["Revenue (before tax)", "Tax on invoices", "Check with your accountant before you file.", "Sales tax 8.25%", "$82.50"]) expect(us).toContain(text);
    const india = page(null, { currency: "INR", locale: "en-IN" });
    expect(india).toContain("Revenue (order totals)");
    expect(india).not.toContain("Tax on invoices");

    const sheets = financeSheets(r.finance, r.receivables, r.payables, false, "USD", r.tax);
    expect(sheets[0].rows[0]).toEqual(["Revenue (before tax, $)", 1000]);
    expect(sheets.find((s) => s.title === "Tax")).toEqual({ title: "Tax", columns: ["Location", "Tax", "Rate (%)", "Invoices", "Before tax ($)", "Tax amount ($)"], rows: [[null, "Sales tax", 8.25, 1, 1000, 82.5]] });
    expect(financeSheets(r.finance, r.receivables, r.payables).map((s) => s.title)).not.toContain("Tax");
  });
});
