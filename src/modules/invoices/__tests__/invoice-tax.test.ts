import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { pdfTextLines } from "../../../../packages/contract/__tests__/pdf-text";
import { InvoicePaper } from "@/app/(app)/invoices/_components/invoice-paper";
import { prisma } from "@/lib/db";
import { createCustomer } from "@/modules/customers/customer";
import { createOrder, updateOrder, type OrderInput } from "@/modules/orders/order";
import { recordPayment } from "@/modules/payments/payment";
import { saveGstSettings } from "@/modules/payments/payment-settings";
import { saveTaxSettings } from "@/modules/payments/tax-settings";
import type { TaxLine } from "@platterly/contract/tax";
import { buildInvoiceDocument } from "../invoice-document";
import { renderInvoicePdf } from "../invoice-pdf";
import { createInvoiceOnKitchenHandoff, generateInvoiceFromOrder, getInvoice, invoiceTaxChoice, orderInvoiceTaxChoice, setInvoiceTax } from "../invoice";

// Worldwide W6, Task 5: invoices, receipts and the PDF with tax on top. Real database.

const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  const where = { organizationId: { in: orgIds } };
  await prisma.auditLog.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.payment.deleteMany({ where });
  await prisma.invoice.deleteMany({ where });
  await prisma.order.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

const DAY = new Date("2027-03-05");
const CURRENCY = { IN: "INR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD" } as const;

async function kitchen(countryCode: keyof typeof CURRENCY, setup: { number?: string; lines?: TaxLine[]; gst?: boolean } = {}) {
  const org = await prisma.organization.create({
    data: { id: crypto.randomUUID(), name: "Tax Test Kitchen", slug: `itax-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode, currency: CURRENCY[countryCode], gstShowOnInvoices: setup.gst ?? false, gstNumber: countryCode === "IN" ? "29ABCDE1234F1Z5" : null },
  });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  if (setup.lines) await saveTaxSettings(org.id, { number: setup.number ?? "", lines: setup.lines });
  const customer = await createCustomer(org.id, { name: "Asha Rao", phone: countryCode === "IN" ? "9876543210" : "+15125550188" }, actor.id);
  const input = (price: number, patch: Partial<OrderInput> = {}): OrderInput => ({ customerId: customer.id, eventStartDate: DAY, eventEndDate: DAY, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: DAY, mealType: "DINNER", price }], ...patch });
  const order = (price: number, patch: Partial<OrderInput> = {}) => createOrder(org.id, input(price, patch), actor.id);
  return { org, actor, input, order };
}
const US = [{ name: "Sales tax", rate: 8.25 }];
const usKitchen = () => kitchen("US", { lines: US });
const QUEBEC = [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975, number: "1234567890 TQ0001" }];

type Row = Awaited<ReturnType<typeof getInvoice>>;
const money = (i: NonNullable<Row> | Awaited<ReturnType<typeof generateInvoiceFromOrder>>) => ({ total: Number(i.total), net: Number(i.taxableValue), gst: [i.gstEnabled, Number(i.cgst), Number(i.sgst), Number(i.igst)] });
const lineSum = (i: { items: { amount: unknown }[] }) => Math.round(i.items.reduce((s, l) => s + Number(l.amount), 0) * 100) / 100;
async function shown(organizationId: string, id: string, paid = 0) {
  const doc = buildInvoiceDocument((await getInvoice(organizationId, id))!, paid);
  const page = renderToStaticMarkup(h(InvoicePaper, { doc })).replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const pdf = pdfTextLines(renderInvoicePdf(doc)).map((line) => line.replace(/^p\d+ \S+ \S+ @\S+ /, "")).join("\n");
  return { doc, page, pdf, rows: doc.summary.map((r) => [r.label, r.value]) };
}
/** The texts appear, in this order. */
const inOrder = (text: string, words: string[]) => {
  let at = 0;
  for (const word of words) {
    const next = text.indexOf(word, at);
    expect(next, `"${word}" after position ${at}`).toBeGreaterThanOrEqual(0);
    at = next + word.length;
  }
};
const orderNow = async (id: string) => {
  const o = await prisma.order.findUniqueOrThrow({ where: { id } });
  return { total: Number(o.total), tax: Number(o.taxTotal), balance: Number(o.balance), off: o.taxOff };
};

describe("an invoice abroad", () => {
  it("US: the lines add up to the price without tax, and the tax comes from the order, not from today's settings", async () => {
    const { org, order } = await usKitchen();
    const o = await order(1000);
    await saveTaxSettings(org.id, { number: "", lines: [{ name: "Sales tax", rate: 10 }] });
    const invoice = await generateInvoiceFromOrder(org.id, o.id);
    expect(money(invoice)).toEqual({ total: 1082.5, net: 1000, gst: [false, 0, 0, 0] });
    expect(invoice.taxLines).toEqual([{ name: "Sales tax", rate: 8.25, amount: 82.5 }]);
    expect(lineSum(invoice)).toBe(1000);
    expect(invoice.items.some((i) => i.description === "Adjustment" || i.hsnSac !== null)).toBe(false);
    expect(Number(invoice.gstRate)).toBe(0);
  });

  it("US: page and PDF show Subtotal, Sales tax, Total, Amount Paid, Balance Due, with a discount before the tax", async () => {
    const { org, order } = await usKitchen();
    const plain = await generateInvoiceFromOrder(org.id, (await order(1000)).id);
    const a = await shown(org.id, plain.id, 500);
    expect(a.rows).toEqual([["Subtotal", 1000], ["Sales tax 8.25%", 82.5], ["Total", 1082.5], ["Amount Paid", 500], ["Balance Due", 582.5]]);
    const words = ["Payment Summary", "Subtotal", "$1,000.00", "Sales tax 8.25%", "$82.50", "Total", "$1,082.50", "Amount Paid", "$500.00", "Balance Due", "$582.50"];
    inOrder(a.page, words);
    inOrder(a.pdf, words);
    for (const text of [a.page, a.pdf]) expect(text).not.toMatch(/GST|HSN|Taxable value|Adjustment/);
    const cut = await generateInvoiceFromOrder(org.id, (await order(1000, { discountMode: "PERCENTAGE", discountRate: 10 })).id);
    expect((await shown(org.id, cut.id)).rows).toEqual([["Original Amount", 1000], ["Discount", 100], ["Subtotal", 900], ["Sales tax 8.25%", 74.25], ["Total", 974.25], ["Amount Paid", 0], ["Balance Due", 974.25]]);
  });

  it("Quebec: each tax on its own line with both registration numbers, never one combined rate", async () => {
    const { org, order } = await kitchen("CA", { number: "123456782RT0001", lines: QUEBEC });
    const invoice = await generateInvoiceFromOrder(org.id, (await order(1000)).id);
    const a = await shown(org.id, invoice.id);
    for (const text of [a.page, a.pdf]) {
      inOrder(text, ["GST/HST number 123456782RT0001", "QST number 1234567890 TQ0001", "GST 5%", "QST 9.975%"]);
      expect(text).not.toMatch(/14\.97/);
    }
    expect(a.doc.title).toBe("INVOICE");
    expect(a.rows).toContainEqual(["Total", 1149.75]);
  });

  it("Quebec: an order made before the QST number was saved still prints it", async () => {
    const { org, order } = await kitchen("CA", { number: "123456782RT0001", lines: [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975 }] });
    const o = await order(1000);
    await saveTaxSettings(org.id, { number: "123456782RT0001", lines: QUEBEC });
    const invoice = await generateInvoiceFromOrder(org.id, o.id);
    expect((await shown(org.id, invoice.id)).page).toContain("QST number 1234567890 TQ0001");
  });

  it("UK: VAT number, and for each line its VAT rate and the amount without VAT", async () => {
    const { org, order } = await kitchen("GB", { number: "GB980780684", lines: [{ name: "VAT", rate: 20 }] });
    const invoice = await generateInvoiceFromOrder(org.id, (await order(1000, { transportationCost: 33.33, customCharges: [{ label: "Service", amount: 0, mode: "PERCENTAGE", rate: 3.333 }] })).id);
    const a = await shown(org.id, invoice.id);
    expect(a.doc.tax?.net).toBe(lineSum(invoice));
    for (const text of [a.page, a.pdf]) {
      expect(text).toContain("VAT number GB980780684");
      expect(text.toUpperCase()).toContain("AMOUNT EXCL. VAT");
      // Three charge lines, each with its rate, and the summary's own "VAT 20%".
      expect(text.match(/(?<!VAT )\b20%/g)?.length).toBe(3);
      inOrder(text, ["Subtotal", "VAT 20%", "Total"]);
    }
  });

  it("Australia: TAX INVOICE with a GST line, INVOICE without one", async () => {
    const { org, order } = await kitchen("AU", { number: "51 824 753 556", lines: [{ name: "GST", rate: 10 }] });
    const taxed = await shown(org.id, (await generateInvoiceFromOrder(org.id, (await order(100)).id)).id);
    expect(taxed.doc.title).toBe("TAX INVOICE");
    for (const text of [taxed.page, taxed.pdf]) inOrder(text, ["TAX INVOICE"]);
    expect(taxed.page).toContain("ABN 51 824 753 556");
    const free = await shown(org.id, (await generateInvoiceFromOrder(org.id, (await order(100, { taxOff: true })).id)).id);
    expect(free.doc.title).toBe("INVOICE");
    expect(free.page).not.toContain("TAX INVOICE");
  });

  it("a receipt shows the tax number and no tax split", async () => {
    const { org, order } = await kitchen("GB", { number: "GB980780684", lines: [{ name: "VAT", rate: 20 }] });
    const o = await order(1000);
    const payment = await recordPayment({ organizationId: org.id, orderId: o.id, amount: 600, type: "ADVANCE", method: "CASH" });
    const receipt = await prisma.invoice.findFirstOrThrow({ where: { receiptForPaymentId: payment.id } });
    const a = await shown(org.id, receipt.id, 600);
    expect(a.rows).toEqual([["Order Total", 1200], ["Received (this receipt)", 600], ["Total Paid So Far", 600], ["Balance Due", 600]]);
    for (const text of [a.page, a.pdf]) {
      expect(text).toContain("VAT number GB980780684");
      expect(text).not.toMatch(/VAT 20%|EXCL\. VAT/i);
    }
  });
});

describe("Charge tax, on Create Invoice and on a draft", () => {
  it("off on Create Invoice: the order and its invoice both lose the tax; back on at the order's own rate", async () => {
    const { org, actor, order } = await usKitchen();
    const o = await order(1000);
    const invoice = await generateInvoiceFromOrder(org.id, o.id, { chargeTax: false, actorUserId: actor.id });
    expect(money(invoice)).toMatchObject({ total: 1000, net: 1000 });
    expect(invoice.taxLines).toEqual([]);
    expect(await orderNow(o.id)).toEqual({ total: 1000, tax: 0, balance: 1000, off: true });
    expect(await prisma.auditLog.count({ where: { organizationId: org.id, action: "invoice.tax_changed", recordId: invoice.id } })).toBe(1);

    await saveTaxSettings(org.id, { number: "", lines: [{ name: "Sales tax", rate: 10 }] });
    await setInvoiceTax(org.id, invoice.id, true, actor.id);
    expect(money((await getInvoice(org.id, invoice.id))!)).toMatchObject({ total: 1082.5, net: 1000 });
    expect(await orderNow(o.id)).toEqual({ total: 1082.5, tax: 82.5, balance: 1082.5, off: false });
    expect(await prisma.auditLog.count({ where: { organizationId: org.id, action: "invoice.tax_changed", recordId: invoice.id } })).toBe(2);
  });

  it("UK: 1200 becomes 1000, and an automatic invoice follows the order", async () => {
    const { org, actor, order, input } = await kitchen("GB", { lines: [{ name: "VAT", rate: 20 }] });
    const o = await order(1000);
    expect(Number((await createInvoiceOnKitchenHandoff(org.id, o.id, actor.id))?.total)).toBe(1200);
    const second = await order(1000);
    await updateOrder(org.id, second.id, input(1000, { taxOff: true }), actor.id);
    expect(Number((await createInvoiceOnKitchenHandoff(org.id, second.id, actor.id))?.total)).toBe(1000);
  });

  it("does not touch the rest of the price, even when the menu's price has changed since", async () => {
    const { org, actor, order } = await usKitchen();
    const o = await order(1000);
    // Stands for a frozen price that a fresh calculation would no longer give.
    await prisma.mealPlanEntry.updateMany({ where: { orderId: o.id }, data: { price: 5000 } });
    const invoice = await generateInvoiceFromOrder(org.id, o.id, { chargeTax: false, actorUserId: actor.id });
    expect(Number(invoice.total)).toBe(1000);
    expect(await orderNow(o.id)).toMatchObject({ total: 1000, off: true });
  });

  it("is refused when the customer has paid more than the new total, and nothing changes", async () => {
    const { org, actor, order } = await usKitchen();
    const refusal = { message: "The customer has already paid more than the total without tax.", key: "invoices.errors.paidOverNet" };
    const o = await order(1000);
    await recordPayment({ organizationId: org.id, orderId: o.id, amount: 1082.5, type: "FINAL", method: "CASH" });
    await expect(generateInvoiceFromOrder(org.id, o.id, { chargeTax: false })).rejects.toMatchObject(refusal);
    expect(await prisma.invoice.count({ where: { orderId: o.id, type: "INVOICE" } })).toBe(0);
    const invoice = await generateInvoiceFromOrder(org.id, o.id);
    await expect(setInvoiceTax(org.id, invoice.id, false, actor.id)).rejects.toMatchObject(refusal);
    expect(await orderNow(o.id)).toEqual({ total: 1082.5, tax: 82.5, balance: 0, off: false });
    expect(Number((await getInvoice(org.id, invoice.id))!.total)).toBe(1082.5);
  });

  it("a part payment stays: the balance and both statuses follow the new total", async () => {
    const { org, actor, order } = await usKitchen();
    const o = await order(1000);
    const invoice = await generateInvoiceFromOrder(org.id, o.id);
    await recordPayment({ organizationId: org.id, orderId: o.id, amount: 1000, type: "ADVANCE", method: "CASH" });
    await setInvoiceTax(org.id, invoice.id, false, actor.id);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect([after.paymentStatus, Number(after.balance)]).toEqual(["PAID", 0]);
    expect((await getInvoice(org.id, invoice.id))!.status).toBe("PAID");
  });

  it("is refused on a sent or cancelled invoice, a receipt, and another kitchen's invoice", async () => {
    const { org, actor, order } = await usKitchen();
    const o = await order(1000);
    const invoice = await generateInvoiceFromOrder(org.id, o.id);
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "SENT", sentAt: new Date() } });
    await expect(setInvoiceTax(org.id, invoice.id, false, actor.id)).rejects.toMatchObject({ message: "Cancel this invoice and make a new one to change its tax.", key: "invoices.errors.taxSent" });
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED", sentAt: null } });
    await expect(setInvoiceTax(org.id, invoice.id, false, actor.id)).rejects.toMatchObject({ key: "invoices.errors.taxSent" });
    await recordPayment({ organizationId: org.id, orderId: o.id, amount: 10, type: "ADVANCE", method: "CASH" });
    const receipt = await prisma.invoice.findFirstOrThrow({ where: { orderId: o.id, type: "RECEIPT" } });
    await expect(setInvoiceTax(org.id, receipt.id, false, actor.id)).rejects.toThrow();
    const other = await usKitchen();
    await expect(setInvoiceTax(other.org.id, invoice.id, false, other.actor.id)).rejects.toThrow();
    expect(await orderNow(o.id)).toMatchObject({ total: 1082.5 });
  });

  it("the pages are told what the switch does, and nothing when there is no tax to charge", async () => {
    const { org, order } = await usKitchen();
    const o = await order(1000);
    expect(await orderInvoiceTaxChoice(org.id, o)).toMatchObject({ india: false, extra: true, on: true, net: 1000, lines: US, gst: null });
    const invoice = await generateInvoiceFromOrder(org.id, o.id, { chargeTax: false });
    expect(await invoiceTaxChoice(org.id, invoice.id)).toMatchObject({ on: false, net: 1000, lines: US });
    await prisma.invoice.update({ where: { id: invoice.id }, data: { sentAt: new Date(), status: "SENT" } });
    expect(await invoiceTaxChoice(org.id, invoice.id)).toBeNull();
    const none = await kitchen("US");
    expect(await orderInvoiceTaxChoice(none.org.id, await none.order(1000))).toBeNull();
    const noGst = await kitchen("IN");
    expect(await orderInvoiceTaxChoice(noGst.org.id, await noGst.order(1000))).toBeNull();
  });
});

describe("an invoice in India", () => {
  it("new order: GST on top, HSN/SAC as today, and no 'Prices include GST.'", async () => {
    const { org, order } = await kitchen("IN", { gst: true });
    const invoice = await generateInvoiceFromOrder(org.id, (await order(100000)).id);
    expect(money(invoice)).toEqual({ total: 105000, net: 100000, gst: [true, 2500, 2500, 0] });
    expect([Number(invoice.gstRate), invoice.gstType, lineSum(invoice), invoice.items[0].hsnSac, invoice.businessTaxNumber]).toEqual([5, "CGST_SGST", 100000, "996333", null]);
    const a = await shown(org.id, invoice.id);
    expect(a.rows).toEqual([["Subtotal", 100000], ["CGST 2.5%", 2500], ["SGST 2.5%", 2500], ["Total", 105000], ["Amount Paid", 0], ["Balance Due", 105000]]);
    for (const text of [a.page, a.pdf]) {
      expect(text).toContain("GSTIN 29ABCDE1234F1Z5");
      expect(text).toContain("996333");
      expect(text).not.toMatch(/Prices include GST|Taxable value/);
      expect(text.match(/CGST 2\.5%/g)?.length).toBe(1);
    }
  });

  it("order from before W6: the GST stays inside the total, as today", async () => {
    const { org, order } = await kitchen("IN", { gst: true });
    const invoice = await generateInvoiceFromOrder(org.id, (await order(105000, { taxExtra: false })).id, { gstRate: 5, gstType: "CGST_SGST", chargeTax: true });
    expect(money(invoice)).toEqual({ total: 105000, net: 100000, gst: [true, 2500, 2500, 0] });
    expect([invoice.taxExtra, invoice.taxLines, lineSum(invoice)]).toEqual([false, [], 105000]);
    const a = await shown(org.id, invoice.id);
    expect(a.doc).not.toHaveProperty("tax");
    expect(a.page).toContain("Prices include GST.");
    expect(a.pdf).toContain("Prices include GST.");
  });

  it("another GST rate or type on Create Invoice changes a new order's total, and not an old one's", async () => {
    const { org, actor, order } = await kitchen("IN", { gst: true });
    const fresh = await order(100000);
    const a = await generateInvoiceFromOrder(org.id, fresh.id, { gstRate: 18, gstType: "IGST", chargeTax: true, actorUserId: actor.id });
    expect(money(a)).toEqual({ total: 118000, net: 100000, gst: [true, 0, 0, 18000] });
    expect(await orderNow(fresh.id)).toMatchObject({ total: 118000, tax: 18000, balance: 118000 });
    const old = await order(118000, { taxExtra: false });
    expect(money(await generateInvoiceFromOrder(org.id, old.id, { gstRate: 18, gstType: "IGST" }))).toEqual({ total: 118000, net: 100000, gst: [true, 0, 0, 18000] });
    expect(await orderNow(old.id)).toMatchObject({ total: 118000, tax: 0 });
  });

  it("a lower rate is refused when the customer has paid more than the new total", async () => {
    const { org, order } = await kitchen("IN", { gst: true });
    const o = await order(100000);
    await recordPayment({ organizationId: org.id, orderId: o.id, amount: 105000, type: "FINAL", method: "CASH" });
    await expect(generateInvoiceFromOrder(org.id, o.id, { gstRate: 1 })).rejects.toMatchObject({ message: "The customer has already paid more than the new total.", key: "invoices.errors.paidOverTotal" });
    expect(await orderNow(o.id)).toMatchObject({ total: 105000 });
  });

  it("Charge GST off: no split and no HSN/SAC; the total drops for a new order and stays for an old one; the draft can go back on", async () => {
    const { org, actor, order } = await kitchen("IN", { gst: true });
    for (const [patch, on, off] of [[{}, 105000, 100000], [{ taxExtra: false }, 100000, 100000]] as const) {
      const o = await order(100000, patch);
      const before = await generateInvoiceFromOrder(org.id, o.id);
      await setInvoiceTax(org.id, before.id, false, actor.id);
      const without = (await getInvoice(org.id, before.id))!;
      expect(money(without)).toEqual({ total: off, net: off, gst: [false, 0, 0, 0] });
      expect([without.items[0].hsnSac, without.businessGstNumber, (await orderNow(o.id)).total]).toEqual([null, "29ABCDE1234F1Z5", off]);
      await setInvoiceTax(org.id, before.id, true, actor.id);
      const back = (await getInvoice(org.id, before.id))!;
      expect(money(back)).toEqual(money(before));
      expect([back.items[0].hsnSac, Number(back.total)]).toEqual(["996333", on]);
    }
  });

  it("an automatic invoice of an old order with Charge GST off has no split; a draft keeps a rate typed for it", async () => {
    const { org, actor, order } = await kitchen("IN", { gst: true });
    const auto = await createInvoiceOnKitchenHandoff(org.id, (await order(100000, { taxExtra: false, taxOff: true })).id, actor.id);
    expect(auto && money(auto)).toEqual({ total: 100000, net: 100000, gst: [false, 0, 0, 0] });
    const typed = await generateInvoiceFromOrder(org.id, (await order(118000, { taxExtra: false })).id, { gstRate: 18, gstType: "IGST" });
    await setInvoiceTax(org.id, typed.id, false, actor.id);
    await setInvoiceTax(org.id, typed.id, true, actor.id);
    expect(money((await getInvoice(org.id, typed.id))!)).toEqual({ total: 118000, net: 100000, gst: [true, 0, 0, 18000] });
  });

  it("the kitchen's later GST switch does not change a new order's invoice", async () => {
    const { org, order } = await kitchen("IN", { gst: true });
    const o = await order(100000);
    await saveGstSettings(org.id, { number: "29ABCDE1234F1Z5", showOnInvoices: false, rate: 18, type: "IGST" });
    expect(money(await generateInvoiceFromOrder(org.id, o.id))).toEqual({ total: 105000, net: 100000, gst: [true, 2500, 2500, 0] });
  });
});
