import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getSetting } from "@/lib/settings/settings";
import { TIME_ZONE_SETTING_KEY } from "@/lib/time/timezone";
import { createCustomer } from "@/modules/customers/customer";
import { generateInvoiceFromOrder } from "@/modules/invoices/invoice";
import { createOrder } from "@/modules/orders/order";
import { changeCountry, countryLock } from "../country-change";

// Worldwide W7 Task 2 (decision 3): a kitchen changes its country in Settings until an invoice or a country-sized unit locks it. Real database.

const orgIds: string[] = [];
const userIds: string[] = [];
const DAY = new Date("2027-03-05");

afterEach(async () => {
  const where = { organizationId: { in: orgIds } };
  await prisma.auditLog.deleteMany({ where });
  await prisma.notification.deleteMany({ where });
  await prisma.invoice.deleteMany({ where });
  await prisma.order.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.recipe.deleteMany({ where });
  await prisma.menuItem.deleteMany({ where });
  await prisma.inventory.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function kitchen(role = "owner") {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Country Test Kitchen", slug: `ctry-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date() } });
  orgIds.push(org.id);
  const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `c-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role, createdAt: new Date() } });
  return { id: org.id, userId: user.id };
}

describe("countryLock", () => {
  it("is open for a new kitchen", async () => {
    expect(await countryLock((await kitchen()).id)).toBeNull();
  });

  it("locks once the kitchen has an invoice", async () => {
    const k = await kitchen();
    const customer = await createCustomer(k.id, { name: "Asha Rao", phone: "9876543210" }, k.userId);
    const order = await createOrder(k.id, { customerId: customer.id, eventStartDate: DAY, eventEndDate: DAY, adultCount: 1, individualPricingEnabled: true, mealPlanEntries: [{ date: DAY, mealType: "DINNER", price: 100 }] } as never, k.userId);
    await generateInvoiceFromOrder(k.id, order.id);
    expect(await countryLock(k.id)).toBe("invoice");
  });

  it("locks on a stock item in cups, but not in pounds", async () => {
    const k = await kitchen();
    await prisma.inventory.create({ data: { organizationId: k.id, name: "Flour", category: "Dry", unit: "lb" } });
    expect(await countryLock(k.id)).toBeNull(); // a pound weighs the same everywhere
    await prisma.inventory.create({ data: { organizationId: k.id, name: "Milk", category: "Dairy", unit: "cup" } });
    expect(await countryLock(k.id)).toBe("customary-unit");
  });

  it("locks on a recipe line entered in pints", async () => {
    const k = await kitchen();
    const item = await prisma.inventory.create({ data: { organizationId: k.id, name: "Milk", category: "Dairy", unit: "ltr" } });
    const dish = await prisma.menuItem.create({ data: { organizationId: k.id, name: "Kheer", foodType: "VEGETARIAN", price: 1 } });
    await prisma.recipe.create({ data: { organizationId: k.id, menuItemId: dish.id, ingredients: { create: [{ inventoryId: item.id, quantity: 0.5, enteredQuantity: 1, enteredUnit: "pint" }] } } });
    expect(await countryLock(k.id)).toBe("customary-unit");
  });
});

describe("changeCountry", () => {
  it("sets the country, its currency, first zone and units, and writes one audit row", async () => {
    const k = await kitchen();
    await changeCountry(k.id, "US", k.userId);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: k.id } });
    expect([org.countryCode, org.currency, org.measurementSystem]).toEqual(["US", "USD", "US_CUSTOMARY"]);
    expect(await getSetting(k.id, TIME_ZONE_SETTING_KEY)).toBe("America/New_York");
    const rows = await prisma.auditLog.findMany({ where: { organizationId: k.id, action: "tenant.country_changed" } });
    expect(rows.map((r) => [r.actorUserId, r.before, r.after])).toEqual([
      [k.userId, { countryCode: "IN", currency: "INR", measurementSystem: "METRIC", timeZone: "Asia/Kolkata" }, { countryCode: "US", currency: "USD", measurementSystem: "US_CUSTOMARY", timeZone: "America/New_York" }],
    ]);
  });

  it("refuses a locked kitchen and changes nothing", async () => {
    const k = await kitchen();
    await prisma.inventory.create({ data: { organizationId: k.id, name: "Milk", category: "Dairy", unit: "gallon" } });
    await expect(changeCountry(k.id, "GB", k.userId)).rejects.toThrow(/locked/i);
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: k.id } })).countryCode).toBe("IN");
  });

  it("refuses anyone but the kitchen's owner, and another kitchen's id", async () => {
    const manager = await kitchen("manager");
    await expect(changeCountry(manager.id, "GB", manager.userId)).rejects.toThrow(/owner/i);
    const mine = await kitchen();
    const theirs = await kitchen();
    await expect(changeCountry(theirs.id, "GB", mine.userId)).rejects.toThrow(/owner/i);
    for (const id of [manager.id, theirs.id]) expect((await prisma.organization.findUniqueOrThrow({ where: { id } })).countryCode).toBe("IN");
    expect(await prisma.auditLog.count({ where: { organizationId: { in: orgIds }, action: "tenant.country_changed" } })).toBe(0);
  });
});
