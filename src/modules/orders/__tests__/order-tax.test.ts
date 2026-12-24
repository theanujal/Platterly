import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createCustomer } from "@/modules/customers/customer";
import { cancelInvoice, generateInvoiceFromOrder } from "@/modules/invoices/invoice";
import { createOrder, updateOrder, type OrderInput } from "@/modules/orders/order";
import { gstLines, netTotal, orderTaxOf } from "@/modules/orders/order-tax";
import { recordPayment } from "@/modules/payments/payment";
import { saveGstSettings } from "@/modules/payments/payment-settings";
import { saveTaxSettings } from "@/modules/payments/tax-settings";
import { convertQuotationToOrder, createQuotation, updateQuotation } from "@/modules/quotations/quotation";
import { DEFAULT_PRICING, savedPricing, savedQuotationPricing } from "@/modules/roles/keep-pricing";

// Worldwide W6, Task 3: tax is added on top of the price. Real database.

const orgIds: string[] = [];
const userIds: string[] = [];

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
  orgIds.length = 0;
  userIds.length = 0;
});

const DAY = new Date("2027-03-05");
const US = [{ name: "Sales tax", rate: 8.25 }];

async function kitchen(countryCode: "IN" | "US" | "GB" | "CA", currency: string, gst = false) {
  const org = await prisma.organization.create({
    data: { id: crypto.randomUUID(), name: "Tax Test Kitchen", slug: `tax-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode, currency, gstShowOnInvoices: gst, gstNumber: gst ? "29ABCDE1234F1Z5" : null },
  });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  const customer = await createCustomer(org.id, { name: "Asha Rao", phone: countryCode === "IN" ? "9876543210" : "+15125550188" }, actor.id);
  const input = (price: number, patch: Partial<OrderInput> = {}): OrderInput => ({
    customerId: customer.id,
    eventStartDate: DAY,
    eventEndDate: DAY,
    adultCount: 1,
    individualPricingEnabled: true,
    mealPlanEntries: [{ date: DAY, mealType: "DINNER", price }],
    ...patch,
  });
  return { org, actor, input };
}

async function usKitchen() {
  const k = await kitchen("US", "USD");
  await saveTaxSettings(k.org.id, { number: "", lines: US });
  return k;
}

const amounts = (order: { total: unknown; taxTotal: unknown; balance?: unknown; taxLines: unknown }) => ({
  total: Number(order.total),
  tax: Number(order.taxTotal),
  lines: (order.taxLines as { name: string; amount: number }[]).map((line) => [line.name, line.amount]),
});

describe("gstLines, orderTaxOf, netTotal", () => {
  it("5% is CGST 2.5 + SGST 2.5, or IGST 5; 0% is no tax", () => {
    expect(gstLines(5, "CGST_SGST")).toEqual([{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 2.5 }]);
    expect(gstLines(5, "IGST")).toEqual([{ name: "IGST", rate: 5 }]);
    expect(gstLines(0, "IGST")).toEqual([]);
  });
  it("there are no lines on an order from before W6, or when its tax is off", () => {
    const row = { taxLines: [{ name: "VAT", rate: 20, amount: 200 }], taxExtra: true, taxOff: false };
    expect(orderTaxOf(row)).toEqual([{ name: "VAT", rate: 20, amount: 200 }]);
    expect(orderTaxOf({ ...row, taxOff: true })).toEqual([]);
    expect(orderTaxOf({ ...row, taxExtra: false })).toEqual([]);
  });
  it("netTotal is the total without its tax", () => {
    expect(netTotal({ total: "1082.50", taxTotal: "82.50" })).toBe(1000);
  });
});

describe("an order abroad", () => {
  it("adds the kitchen's tax on top, and the balance includes it", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000), actor.id);
    expect(amounts(order)).toEqual({ total: 1082.5, tax: 82.5, lines: [["Sales tax", 82.5]] });
    expect(Number(order.balance)).toBe(1082.5);
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 1000, type: "ADVANCE", method: "CASH" });
    const paid = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect([paid.paymentStatus, Number(paid.balance)]).toEqual(["PARTIALLY_PAID", 82.5]);
  });

  it("the tax follows the discount", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000, { discountMode: "PERCENTAGE", discountRate: 10 }), actor.id);
    expect(amounts(order)).toEqual({ total: 974.25, tax: 74.25, lines: [["Sales tax", 74.25]] });
  });

  it("new kitchen rates do not change an existing order, even after it is saved again", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000), actor.id);
    await saveTaxSettings(org.id, { number: "", lines: [{ name: "Sales tax", rate: 10 }] });
    expect(amounts(await updateOrder(org.id, order.id, input(1000), actor.id)).total).toBe(1082.5);
    expect(amounts(await createOrder(org.id, input(1000), actor.id)).total).toBe(1100);
  });

  it("tax off: the price alone, the rates kept; back on at the same rates", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000), actor.id);
    await saveTaxSettings(org.id, { number: "", lines: [{ name: "Sales tax", rate: 10 }] });
    const off = await updateOrder(org.id, order.id, input(1000, { taxOff: true }), actor.id);
    expect([Number(off.total), Number(off.taxTotal), Number(off.balance)]).toEqual([1000, 0, 1000]);
    expect(off.taxLines).toMatchObject(US);
    expect(amounts(await updateOrder(org.id, order.id, input(1000, { taxOff: false }), actor.id)).total).toBe(1082.5);
  });

  it("takes a rate typed on the order, and refuses a tax that is not the country's", async () => {
    const { org, actor, input } = await usKitchen();
    expect(amounts(await createOrder(org.id, input(1000, { tax: [{ name: "Sales tax", rate: 6 }] }), actor.id)).total).toBe(1060);
    await expect(createOrder(org.id, input(1000, { tax: [{ name: "VAT", rate: 6 }] }), actor.id)).rejects.toMatchObject({ key: "orders.errors.tax" });
    await expect(createOrder(org.id, input(1000, { tax: [{ name: "Sales tax", rate: 31 }] }), actor.id)).rejects.toMatchObject({ key: "orders.errors.tax" });
  });

  it("refuses a tax change while the order has an invoice, but not other changes", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000), actor.id);
    const invoice = await generateInvoiceFromOrder(org.id, order.id);
    const refusal = { message: "This order has an invoice, so its tax can't change. Cancel the invoice first.", key: "orders.errors.taxInvoiced" };
    await expect(updateOrder(org.id, order.id, input(1000, { tax: [{ name: "Sales tax", rate: 6 }] }), actor.id)).rejects.toMatchObject(refusal);
    await expect(updateOrder(org.id, order.id, input(1000, { taxOff: true }), actor.id)).rejects.toMatchObject(refusal);
    await updateOrder(org.id, order.id, input(1000, { tax: US, taxOff: false, notes: "Ring the bell" }), actor.id);
    await cancelInvoice(org.id, invoice.id, actor.id);
    expect(Number((await updateOrder(org.id, order.id, input(1000, { taxOff: true }), actor.id)).total)).toBe(1000);
  });

  it("a person without the price right keeps the stored tax, and a new order of theirs gets the kitchen's", async () => {
    const { org, actor, input } = await usKitchen();
    const order = await createOrder(org.id, input(1000, { tax: [{ name: "Sales tax", rate: 6 }], taxOff: true }), actor.id);
    expect(await savedPricing(org.id, order.id)).toMatchObject({ tax: [{ name: "Sales tax", rate: 6 }], taxOff: true });
    const quotation = await createQuotation(org.id, input(1000, { tax: [{ name: "Sales tax", rate: 6 }] }), actor.id);
    expect(await savedQuotationPricing(org.id, quotation.id)).toMatchObject({ tax: [{ name: "Sales tax", rate: 6 }], taxOff: false });
    // The menu has the price: DEFAULT_PRICING turns typed prices off, so only the tax lines are checked here.
    expect((await createOrder(org.id, { ...input(1000), ...DEFAULT_PRICING }, actor.id)).taxLines).toMatchObject(US);
  });
});

describe("an order in India", () => {
  it("adds CGST + SGST or IGST when the kitchen shows GST on invoices", async () => {
    const { org, actor, input } = await kitchen("IN", "INR", true);
    expect(amounts(await createOrder(org.id, input(100000), actor.id))).toEqual({ total: 105000, tax: 5000, lines: [["CGST", 2500], ["SGST", 2500]] });
    await saveGstSettings(org.id, { number: "29ABCDE1234F1Z5", showOnInvoices: true, rate: 5, type: "IGST" });
    expect(amounts(await createOrder(org.id, input(100000), actor.id))).toEqual({ total: 105000, tax: 5000, lines: [["IGST", 5000]] });
  });

  it("adds nothing when GST is off in Settings", async () => {
    const { org, actor, input } = await kitchen("IN", "INR");
    expect(amounts(await createOrder(org.id, input(100000), actor.id))).toEqual({ total: 100000, tax: 0, lines: [] });
  });

  it("Charge GST off and on again", async () => {
    const { org, actor, input } = await kitchen("IN", "INR", true);
    const order = await createOrder(org.id, input(100000), actor.id);
    expect(Number((await updateOrder(org.id, order.id, input(100000, { taxOff: true }), actor.id)).total)).toBe(100000);
    expect(Number((await updateOrder(org.id, order.id, input(100000, { taxOff: false }), actor.id)).total)).toBe(105000);
  });

  it.each([
    ["CGST alone", [{ name: "CGST", rate: 2.5 }]],
    ["unequal halves", [{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 9 }]],
    ["IGST with CGST", [{ name: "CGST", rate: 2.5 }, { name: "IGST", rate: 2.5 }]],
    ["more than 28 in total", [{ name: "CGST", rate: 14.5 }, { name: "SGST", rate: 14.5 }]],
    ["below 0", [{ name: "IGST", rate: -1 }]],
  ])("refuses %s", async (_what, tax) => {
    const { org, actor, input } = await kitchen("IN", "INR", true);
    await expect(createOrder(org.id, input(100000, { tax }), actor.id)).rejects.toMatchObject({ key: "orders.errors.tax" });
  });

  it("an order from before W6 keeps its total, whatever is saved", async () => {
    const { org, actor, input } = await kitchen("IN", "INR", true);
    const old = await createOrder(org.id, input(100000, { taxExtra: false }), actor.id);
    expect(amounts(old)).toEqual({ total: 100000, tax: 0, lines: [] });
    expect(amounts(await updateOrder(org.id, old.id, input(100000, { tax: gstLines(18, "IGST"), taxOff: false }), actor.id))).toEqual({ total: 100000, tax: 0, lines: [] });
    expect(Number((await updateOrder(org.id, old.id, input(100000, { taxOff: true }), actor.id)).total)).toBe(100000);
    expect(Number((await updateOrder(org.id, old.id, input(90000, { taxOff: false }), actor.id)).total)).toBe(90000);
    await recordPayment({ organizationId: org.id, orderId: old.id, amount: 40000, type: "ADVANCE", method: "CASH" });
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: old.id } })).balance)).toBe(50000);
  });
});

describe("a quotation", () => {
  const accept = (id: string) => prisma.quotation.update({ where: { id }, data: { status: "ACCEPTED" } });

  it("UK: VAT on top, and the order keeps the quotation's rate when the kitchen's has changed since", async () => {
    const { org, actor, input } = await kitchen("GB", "GBP");
    await saveTaxSettings(org.id, { number: "", lines: [{ name: "VAT", rate: 20 }] });
    const quotation = await createQuotation(org.id, input(1000), actor.id);
    expect(amounts(quotation)).toEqual({ total: 1200, tax: 200, lines: [["VAT", 200]] });
    await saveTaxSettings(org.id, { number: "", lines: [{ name: "VAT", rate: 5 }] });
    expect(Number((await updateQuotation(org.id, quotation.id, input(1000), actor.id)).total)).toBe(1200);
    await accept(quotation.id);
    expect(amounts(await convertQuotationToOrder(org.id, quotation.id, actor.id))).toEqual({ total: 1200, tax: 200, lines: [["VAT", 200]] });
  });

  it("no tax on the quotation is no tax on its order, with the rates kept", async () => {
    const { org, actor, input } = await usKitchen();
    const quotation = await createQuotation(org.id, input(1000, { taxOff: true }), actor.id);
    await accept(quotation.id);
    const order = await convertQuotationToOrder(org.id, quotation.id, actor.id);
    expect([Number(order.total), order.taxOff, order.taxExtra]).toEqual([1000, true, true]);
    expect(order.taxLines).toMatchObject(US);
  });

  it("one from before W6 becomes an order at the same total, with GST still inside", async () => {
    const { org, actor, input } = await kitchen("IN", "INR", true);
    const quotation = await createQuotation(org.id, input(100000), actor.id);
    await prisma.quotation.update({ where: { id: quotation.id }, data: { taxExtra: false, taxLines: [] } });
    expect(Number((await updateQuotation(org.id, quotation.id, input(100000, { tax: gstLines(5, "IGST") }), actor.id)).total)).toBe(100000);
    await accept(quotation.id);
    const order = await convertQuotationToOrder(org.id, quotation.id, actor.id);
    expect([Number(order.total), Number(order.taxTotal), order.taxExtra]).toEqual([100000, 0, false]);
  });

  it("refuses a tax that is not the country's", async () => {
    const { org, actor, input } = await usKitchen();
    await expect(createQuotation(org.id, input(1000, { tax: [{ name: "VAT", rate: 6 }] }), actor.id)).rejects.toMatchObject({ key: "orders.errors.tax" });
  });
});
