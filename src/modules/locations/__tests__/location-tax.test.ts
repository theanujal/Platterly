import { afterEach, describe, expect, it } from "vitest";
import type { TaxLine } from "@platterly/contract/tax";
import { prisma } from "@/lib/db";
import { setSetting } from "@/lib/settings/settings";
import { createCustomer } from "@/modules/customers/customer";
import { updateEventOperations } from "@/modules/events/event";
import { createEventType } from "@/modules/events/event-type";
import { generateInvoiceFromOrder, orderInvoiceTaxChoice } from "@/modules/invoices/invoice";
import { createOrder, syncOrderEvent, updateOrder, type OrderInput } from "@/modules/orders/order";
import { recordPayment } from "@/modules/payments/payment";
import { defaultOrderTax, orderTaxSetup, saveTaxSettings } from "@/modules/payments/tax-settings";
import { loadFinanceReport } from "@/modules/reports/more-reports";
import { addLocation, listLocations, MULTI_LOCATION_KEY, setMultiLocationEnabled, updateLocationDetails, type LocationDetails } from "../locations";

// Worldwide W6, Task 7: a location's own address, tax number and rates. Real database.

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];

afterEach(async () => {
  const where = { organizationId: { in: orgIds } };
  await prisma.auditLog.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.payment.deleteMany({ where });
  await prisma.invoice.deleteMany({ where });
  await prisma.event.deleteMany({ where });
  await prisma.order.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  orgIds.length = 0;
  userIds.length = 0;
  planIds.length = 0;
});

const DAY = new Date("2027-03-05");
const salesTax = (rate: number): TaxLine[] => [{ name: "Sales tax", rate }];
const BLANK: LocationDetails = { addressLine1: "", city: "", region: "", postalCode: "", taxNumber: "", taxLines: null };

/** A kitchen with its default location, "Main", and "Dallas". */
async function kitchen(countryCode: "IN" | "US" | "CA", currency: string, lines: TaxLine[] = []) {
  const plan = await prisma.subscriptionPlan.create({ data: { code: `lt-${crypto.randomUUID()}`, name: "Multi Test", multiLocation: true } });
  planIds.push(plan.id);
  const india = countryCode === "IN";
  const org = await prisma.organization.create({
    data: {
      id: crypto.randomUUID(), name: "Loc Tax Kitchen", slug: `ltax-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode, currency,
      addressLine1: "1 Head Office", city: "Home City", state: "Home State", postalCode: "00001", gstShowOnInvoices: india, gstNumber: india ? "29ABCDE1234F1Z5" : null,
    },
  });
  orgIds.push(org.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  if (!india) await saveTaxSettings(org.id, { number: countryCode === "US" ? "KITCHEN-1" : "", lines });
  await setMultiLocationEnabled(org.id, true, actor.id);
  const dallas = await addLocation(org.id, "Dallas", actor.id);
  const main = (await listLocations(org.id)).find((l) => l.isDefault)!;
  const customer = await createCustomer(org.id, { name: "Asha Rao", phone: india ? "9876543210" : "+15125550188" }, actor.id);
  const type = await createEventType(org.id, { name: "Banquet" }, actor.id);
  const input = (patch: Partial<OrderInput> = {}): OrderInput => ({ customerId: customer.id, eventTypeId: type.id, eventStartDate: DAY, eventEndDate: DAY, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: DAY, mealType: "DINNER", price: 1000 }], ...patch });
  const set = (id: string, patch: Partial<LocationDetails>) => updateLocationDetails(org.id, id, { ...BLANK, ...patch }, actor.id);
  /** An order the way the order action makes it: created, then its event at the location. */
  const orderAt = async (locationId: string | null, patch: Partial<OrderInput> = {}) => {
    const order = await createOrder(org.id, input({ locationId, ...patch }), actor.id);
    const event = await syncOrderEvent(org.id, order.id, actor.id, locationId);
    return { order, event: event! };
  };
  return { org, actor, plan, main, dallas, input, set, orderAt };
}
/** Austin 8.25% (the default location), Dallas blank, the kitchen's own rate 6%. */
async function texas() {
  const k = await kitchen("US", "USD", salesTax(6));
  await k.set(k.main.id, { taxLines: salesTax(8.25) });
  return k;
}
const taxOf = async (orderId: string) => {
  const o = await prisma.order.findUniqueOrThrow({ where: { id: orderId } });
  return { rates: (o.taxLines as TaxLine[]).map((l) => l.rate), tax: Number(o.taxTotal), total: Number(o.total), balance: Number(o.balance) };
};

describe("the tax a new order starts with", () => {
  it("is the location's own; a blank location uses the kitchen's, and an empty list is no tax", async () => {
    const { org, main, dallas, set, orderAt } = await texas();
    expect(await taxOf((await orderAt(main.id)).order.id)).toEqual({ rates: [8.25], tax: 82.5, total: 1082.5, balance: 1082.5 });
    expect(await taxOf((await orderAt(dallas.id)).order.id)).toEqual({ rates: [6], tax: 60, total: 1060, balance: 1060 });
    await set(dallas.id, { taxLines: [] });
    expect(await taxOf((await orderAt(dallas.id)).order.id)).toMatchObject({ rates: [], total: 1000 });
    expect((await orderTaxSetup(org.id, undefined, false, main.id)).defaults).toEqual([{ name: "Sales tax", rate: "8.25" }]);
  });

  it("without a location is the default location's", async () => {
    const { org, orderAt } = await texas();
    expect(await defaultOrderTax(org.id)).toEqual(salesTax(8.25));
    expect((await taxOf((await orderAt(null)).order.id)).rates).toEqual([8.25]);
  });

  it("ignores the location when multiple locations are off, or the plan no longer has them", async () => {
    const { org, plan, main, orderAt } = await texas();
    await setSetting(org.id, MULTI_LOCATION_KEY, false);
    expect(await defaultOrderTax(org.id, main.id)).toEqual(salesTax(6));
    await setSetting(org.id, MULTI_LOCATION_KEY, true);
    await prisma.subscriptionPlan.update({ where: { id: plan.id }, data: { multiLocation: false } });
    const { order } = await orderAt(main.id);
    expect((await taxOf(order.id)).rates).toEqual([6]);
    expect(await generateInvoiceFromOrder(org.id, order.id)).toMatchObject({ locationName: null, businessTaxNumber: "KITCHEN-1" });
  });
});

describe("moving an order to another location", () => {
  it("gives it the new location's tax, and says so", async () => {
    const { org, actor, main, dallas, orderAt } = await texas();
    const { order, event } = await orderAt(main.id);
    expect((await updateEventOperations(org.id, event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toEqual({ changed: true, location: "Dallas" });
    expect(await taxOf(order.id)).toEqual({ rates: [6], tax: 60, total: 1060, balance: 1060 });
    expect(await prisma.auditLog.count({ where: { organizationId: org.id, action: "order.tax_moved", recordId: order.id } })).toBe(1);
    // Not assigned counts as the default location.
    expect((await updateEventOperations(org.id, event.id, { assignedKitchenId: null }, actor.id)).tax).toEqual({ changed: true, location: "Main" });
    expect((await taxOf(order.id)).rates).toEqual([8.25]);
  });

  it("keeps a rate typed by hand", async () => {
    const { org, actor, main, dallas, orderAt } = await texas();
    const { order, event } = await orderAt(main.id, { tax: salesTax(5) });
    expect((await updateEventOperations(org.id, event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toEqual({ changed: false, location: "Dallas" });
    expect(await taxOf(order.id)).toMatchObject({ rates: [5], total: 1050 });
  });

  it("says nothing when both locations charge the same, or the change is not a move", async () => {
    const { org, actor, main, dallas, set, orderAt } = await texas();
    const { event } = await orderAt(main.id);
    expect((await updateEventOperations(org.id, event.id, { status: "PROCESSING" }, actor.id)).tax).toBeNull();
    await set(dallas.id, { taxLines: salesTax(8.25) });
    expect((await updateEventOperations(org.id, event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toBeNull();
  });

  it("keeps the tax once the price is frozen or the order has an invoice, but still moves it", async () => {
    const { org, actor, main, dallas, orderAt } = await texas();
    const frozen = await orderAt(main.id);
    await prisma.menuSelection.create({ data: { organizationId: org.id, eventId: frozen.event.id, status: "CUSTOMER_APPROVED" } });
    const invoiced = await orderAt(main.id);
    await generateInvoiceFromOrder(org.id, invoiced.order.id);
    for (const { order, event } of [frozen, invoiced]) {
      expect((await updateEventOperations(org.id, event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toEqual({ changed: false, location: "Dallas" });
      expect(await taxOf(order.id)).toMatchObject({ rates: [8.25], total: 1082.5 });
      expect((await prisma.event.findUniqueOrThrow({ where: { id: event.id } })).assignedKitchenId).toBe(dallas.id);
    }
  });

  it("keeps the tax switched off, and never gives lines to an order from before W6", async () => {
    const { org, actor, main, dallas, orderAt } = await texas();
    const off = await orderAt(main.id, { taxOff: true });
    expect((await updateEventOperations(org.id, off.event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toBeNull();
    expect(await taxOf(off.order.id)).toMatchObject({ rates: [6], tax: 0, total: 1000 });
    const old = await orderAt(main.id, { taxExtra: false });
    expect((await updateEventOperations(org.id, old.event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toBeNull();
    expect(await taxOf(old.order.id)).toMatchObject({ rates: [], total: 1000 });
  });
});

describe("the location on its invoices", () => {
  const AUSTIN = { addressLine1: "12 Congress Ave", city: "Austin", region: "Texas", postalCode: "78701" };

  it("prints the location's address and number, on the invoice and the receipt", async () => {
    const { org, main, set, orderAt } = await texas();
    await set(main.id, { ...AUSTIN, taxNumber: "AUSTIN-9", taxLines: salesTax(8.25) });
    const { order } = await orderAt(main.id);
    const want = { businessAddress: "12 Congress Ave, Austin, Texas, 78701", businessTaxNumber: "AUSTIN-9", locationName: "Main" };
    expect(await generateInvoiceFromOrder(org.id, order.id)).toMatchObject(want);
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 10, type: "ADVANCE", method: "CASH" });
    expect(await prisma.invoice.findFirstOrThrow({ where: { orderId: order.id, type: "RECEIPT" } })).toMatchObject(want);
  });

  it("falls back group by group: no street means the kitchen's whole address, never a mix", async () => {
    const { org, dallas, set, orderAt } = await texas();
    await set(dallas.id, { city: "Dallas", postalCode: "75201", taxNumber: "DALLAS-2" });
    expect(await generateInvoiceFromOrder(org.id, (await orderAt(dallas.id)).order.id)).toMatchObject({ businessAddress: "1 Head Office, Home City, Home State, 00001", businessTaxNumber: "DALLAS-2" });
    await set(dallas.id, { addressLine1: "5 Elm St" });
    expect(await generateInvoiceFromOrder(org.id, (await orderAt(dallas.id)).order.id)).toMatchObject({ businessAddress: "5 Elm St", businessTaxNumber: "KITCHEN-1" });
  });

  it("the tax summary has a row for each location", async () => {
    const { org, main, dallas, orderAt } = await texas();
    for (const id of [main.id, dallas.id]) {
      const invoice = await generateInvoiceFromOrder(org.id, (await orderAt(id)).order.id);
      await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "SENT", sentAt: new Date() } });
    }
    const { tax } = await loadFinanceReport({ organizationId: org.id }, { from: null, to: null });
    expect(tax?.rows.map((r) => [r.location, r.rate, r.tax])).toEqual([["Dallas", 6, 60], ["Main", 8.25, 82.5]]);
  });

  it("Charge tax on an order without lines uses its location's rate", async () => {
    const { org, main, dallas, set, orderAt } = await texas();
    await set(dallas.id, { taxLines: salesTax(7) });
    const { order } = await orderAt(dallas.id, { tax: [] });
    expect(await orderInvoiceTaxChoice(org.id, order)).toMatchObject({ on: false, lines: salesTax(7) });
    expect(Number((await generateInvoiceFromOrder(org.id, order.id, { chargeTax: true })).total)).toBe(1070);
    expect(main.id).not.toBe(dallas.id);
  });
});

describe("India", () => {
  it("a location's GSTIN prints on its invoices; without one the invoice is the kitchen's, and moving never changes the tax", async () => {
    const { org, actor, main, dallas, set, orderAt } = await kitchen("IN", "INR");
    await set(dallas.id, { taxNumber: "27abcde1234f1z5" });
    const own = await orderAt(dallas.id);
    const plain = await orderAt(main.id);
    expect(await generateInvoiceFromOrder(org.id, own.order.id)).toMatchObject({ businessGstNumber: "27ABCDE1234F1Z5", businessTaxNumber: null });
    const moved = await orderAt(main.id);
    expect((await updateEventOperations(org.id, moved.event.id, { assignedKitchenId: dallas.id }, actor.id)).tax).toBeNull();
    const invoice = await generateInvoiceFromOrder(org.id, plain.order.id);
    expect(invoice).toMatchObject({ businessGstNumber: "29ABCDE1234F1Z5", businessTaxNumber: null, businessAddress: "1 Head Office, Home City, Home State, 00001" });
    expect([Number(invoice.total), Number(invoice.cgst), Number(invoice.sgst)]).toEqual([1050, 25, 25]);
  });

  it("refuses tax rates", async () => {
    const { main, set } = await kitchen("IN", "INR");
    await expect(set(main.id, { taxLines: [{ name: "IGST", rate: 5 }] })).rejects.toThrow(/GST settings/);
  });
});

describe("saving a location's details", () => {
  it("checks the number, the rates and the state for the kitchen's country, and trims", async () => {
    const { main, set } = await kitchen("CA", "CAD");
    await expect(set(main.id, { taxNumber: "123" })).rejects.toThrow(/GST\/HST number/);
    await expect(set(main.id, { taxLines: [{ name: "VAT", rate: 5 }] })).rejects.toThrow(/tax name/i);
    await expect(set(main.id, { region: "Texas" })).rejects.toThrow(/Province/);
    await expect(set(main.id, { addressLine1: "x".repeat(201) })).rejects.toThrow(/address/i);
    const saved = await set(main.id, { addressLine1: " 5 Rue Peel ", region: "Quebec", taxLines: [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975, number: " 1234567890 TQ0001 " }] });
    expect(saved).toMatchObject({ addressLine1: "5 Rue Peel", city: null, region: "Quebec", taxNumber: null, taxLines: [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975, number: "1234567890 TQ0001" }] });
    expect((await set(main.id, {})).taxLines).toBeNull();
  });

  it("refuses another kitchen's location, to save, to price an order, and to move to", async () => {
    const a = await texas();
    const b = await texas();
    await expect(updateLocationDetails(b.org.id, a.main.id, { ...BLANK, city: "Hijacked" }, b.actor.id)).rejects.toThrow(/doesn't exist/);
    await expect(createOrder(b.org.id, b.input({ locationId: a.main.id }), b.actor.id)).rejects.toThrow(/doesn't exist/);
    const { event } = await b.orderAt(b.main.id);
    await expect(updateEventOperations(b.org.id, event.id, { assignedKitchenId: a.main.id }, b.actor.id)).rejects.toThrow(/doesn't exist/);
    expect((await prisma.kitchen.findUniqueOrThrow({ where: { id: a.main.id } })).city).toBeNull();
  });

  it("refuses while multiple locations are off", async () => {
    const { org, main, set } = await texas();
    await setSetting(org.id, MULTI_LOCATION_KEY, false);
    await expect(set(main.id, { city: "Austin" })).rejects.toThrow(/switch on/i);
  });

  it("a later save of the order keeps the moved tax when the form sends none", async () => {
    const { org, actor, main, dallas, input, orderAt } = await texas();
    const { order, event } = await orderAt(main.id);
    await updateEventOperations(org.id, event.id, { assignedKitchenId: dallas.id }, actor.id);
    await updateOrder(org.id, order.id, input(), actor.id);
    expect(await taxOf(order.id)).toMatchObject({ rates: [6], total: 1060 });
  });
});
