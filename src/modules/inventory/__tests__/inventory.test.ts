import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import {
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  listInventoryItems,
  getInventoryItem,
  recordStockTransaction,
  getInventoryOverviewStats,
  listLowStockItems,
  unitLocked,
  InventoryInUseError,
} from "@/modules/inventory/inventory";
import { createEventType } from "@/modules/events/event-type";
import { createCustomer } from "@/modules/customers/customer";
import { createEvent } from "@/modules/events/event";
import { createSupplier } from "@/modules/suppliers/supplier";
import { createMenuItem } from "@/modules/menus/item";
import { saveRecipe } from "@/modules/recipes/recipe";

const cleanupOrgIds: string[] = [];
const cleanupUserIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.eventRequiredInventory.deleteMany({ where: { event: { organizationId: { in: cleanupOrgIds } } } });
  await prisma.event.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.eventType.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.purchaseOrder.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.recipe.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.menuItem.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.inventory.deleteMany({ where: { organizationId: { in: cleanupOrgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: cleanupOrgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: cleanupUserIds } } });
  cleanupOrgIds.length = 0;
  cleanupUserIds.length = 0;
});

async function makeOrg(country: { countryCode?: string; measurementSystem?: "METRIC" | "US_CUSTOMARY" } = {}) {
  const org = await prisma.organization.create({
    data: { ...country, id: crypto.randomUUID(), name: "Inventory Test Org", slug: `inv-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date() },
  });
  cleanupOrgIds.push(org.id);
  return org;
}

async function makeActor() {
  const actor = await prisma.user.create({
    data: { id: crypto.randomUUID(), name: "Owner", email: `owner-${crypto.randomUUID()}@example.test`, emailVerified: true },
  });
  cleanupUserIds.push(actor.id);
  return actor;
}

describe("Inventory CRUD (Chunk 7)", () => {
  it("createInventoryItem defaults stockCount to 0 with no ledger entry, and writes an AuditLog row", async () => {
    const org = await makeOrg();
    const actor = await makeActor();

    const item = await createInventoryItem(org.id, { name: "Basmati Rice", category: "Grains", unit: "kg" }, actor.id);
    expect(Number(item.stockCount)).toBe(0);

    const transactions = await prisma.inventoryTransaction.count({ where: { inventoryId: item.id } });
    expect(transactions).toBe(0);

    const log = await prisma.auditLog.findFirst({ where: { organizationId: org.id, action: "inventory.create", recordId: item.id } });
    expect(log).not.toBeNull();
  });

  it("createInventoryItem with an opening stock sets stockCount and writes one STOCK_IN ledger entry", async () => {
    const org = await makeOrg();
    const actor = await makeActor();

    const item = await createInventoryItem(org.id, { name: "Sunflower Oil", category: "Oils", unit: "ltr" }, actor.id, 50);
    expect(Number(item.stockCount)).toBe(50);

    const transaction = await prisma.inventoryTransaction.findFirst({ where: { inventoryId: item.id } });
    expect(transaction).not.toBeNull();
    expect(transaction!.type).toBe("STOCK_IN");
    expect(Number(transaction!.quantity)).toBe(50);
    expect(transaction!.note).toBe("Opening stock");
  });

  it("updateInventoryItem changes metadata but never touches stockCount, and writes a before/after AuditLog row", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Paneer", category: "Dairy", unit: "kg" }, actor.id, 10);

    const updated = await updateInventoryItem(
      org.id,
      item.id,
      { name: "Paneer (Fresh)", category: "Dairy", unit: "kg", storageLocation: "Cold Room 1" },
      actor.id,
    );
    expect(updated.name).toBe("Paneer (Fresh)");
    expect(updated.storageLocation).toBe("Cold Room 1");
    expect(Number(updated.stockCount)).toBe(10);

    const log = await prisma.auditLog.findFirst({ where: { organizationId: org.id, action: "inventory.update", recordId: item.id } });
    expect(log).not.toBeNull();
  });

  it("deleteInventoryItem hard-deletes the item and cascades its transactions", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Sugar", category: "Grocery", unit: "kg" }, actor.id, 20);

    await deleteInventoryItem(org.id, item.id, actor.id);

    expect(await prisma.inventory.findUnique({ where: { id: item.id } })).toBeNull();
    expect(await prisma.inventoryTransaction.count({ where: { inventoryId: item.id } })).toBe(0);
    const log = await prisma.auditLog.findFirst({ where: { organizationId: org.id, action: "inventory.delete", recordId: item.id } });
    expect(log).not.toBeNull();
  });

  it("listInventoryItems orders by name and is tenant-isolated; getInventoryItem is tenant-isolated", async () => {
    const orgA = await makeOrg();
    const orgB = await makeOrg();
    const actor = await makeActor();
    await createInventoryItem(orgA.id, { name: "Zesty Lime", category: "Produce", unit: "kg" }, actor.id);
    const first = await createInventoryItem(orgA.id, { name: "Ambient Salt", category: "Grocery", unit: "kg" }, actor.id);
    await createInventoryItem(orgB.id, { name: "Other Tenant's Item", category: "Grocery", unit: "kg" }, actor.id);

    const list = await listInventoryItems(orgA.id);
    expect(list.map((i) => i.name)).toEqual(["Ambient Salt", "Zesty Lime"]);

    expect(await getInventoryItem(orgA.id, first.id)).not.toBeNull();
    expect(await getInventoryItem(orgB.id, first.id)).toBeNull();
  });
});

describe("recordStockTransaction — stock quantity math (Verify line, dev plans/chunk-07-inventory-basic.md)", () => {
  it("STOCK_IN increases stockCount by the quantity and writes a ledger row", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Flour", category: "Grains", unit: "kg" }, actor.id, 10);

    const { item: updated, transaction } = await recordStockTransaction(org.id, item.id, { type: "STOCK_IN", quantity: 15, costUnknown: true }, actor.id);
    expect(Number(updated.stockCount)).toBe(25);
    expect(transaction.type).toBe("STOCK_IN");
    expect(Number(transaction.quantity)).toBe(15);
  });

  it("STOCK_OUT decreases stockCount by the quantity", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Milk", category: "Dairy", unit: "ltr" }, actor.id, 20);

    const { item: updated } = await recordStockTransaction(org.id, item.id, { type: "STOCK_OUT", quantity: 8 }, actor.id);
    expect(Number(updated.stockCount)).toBe(12);
  });

  it("STOCK_OUT rejects a quantity that would take stock below zero, and changes nothing", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Eggs", category: "Dairy", unit: "dozen" }, actor.id, 5);

    await expect(recordStockTransaction(org.id, item.id, { type: "STOCK_OUT", quantity: 10 }, actor.id)).rejects.toThrow(
      "This would take stock below zero.",
    );
    const unchanged = await prisma.inventory.findUniqueOrThrow({ where: { id: item.id } });
    expect(Number(unchanged.stockCount)).toBe(5);
    expect(await prisma.inventoryTransaction.count({ where: { inventoryId: item.id } })).toBe(1); // only the opening-stock entry
  });

  it("ADJUSTMENT applies a positive delta (found extra stock)", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Onions", category: "Produce", unit: "kg" }, actor.id, 30);

    const { item: updated } = await recordStockTransaction(org.id, item.id, { type: "ADJUSTMENT", quantity: 5 }, actor.id);
    expect(Number(updated.stockCount)).toBe(35);
  });

  it("ADJUSTMENT applies a negative delta (wastage correction)", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Tomatoes", category: "Produce", unit: "kg" }, actor.id, 30);

    const { item: updated } = await recordStockTransaction(org.id, item.id, { type: "ADJUSTMENT", quantity: -12 }, actor.id);
    expect(Number(updated.stockCount)).toBe(18);
  });

  it("ADJUSTMENT rejects a negative delta that would take stock below zero", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Chillies", category: "Produce", unit: "kg" }, actor.id, 4);

    await expect(recordStockTransaction(org.id, item.id, { type: "ADJUSTMENT", quantity: -10 }, actor.id)).rejects.toThrow(
      "This would take stock below zero.",
    );
  });

  it("rejects a zero or negative quantity for STOCK_IN/STOCK_OUT, and a zero delta for ADJUSTMENT", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Ghee", category: "Dairy", unit: "kg" }, actor.id, 5);

    await expect(recordStockTransaction(org.id, item.id, { type: "STOCK_IN", quantity: 0 }, actor.id)).rejects.toThrow();
    await expect(recordStockTransaction(org.id, item.id, { type: "STOCK_OUT", quantity: -1 }, actor.id)).rejects.toThrow();
    await expect(recordStockTransaction(org.id, item.id, { type: "ADJUSTMENT", quantity: 0 }, actor.id)).rejects.toThrow();
  });

  it("is tenant-isolated — cannot record a transaction against another tenant's item", async () => {
    const orgA = await makeOrg();
    const orgB = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(orgA.id, { name: "Cardamom", category: "Spices", unit: "kg" }, actor.id, 5);

    await expect(recordStockTransaction(orgB.id, item.id, { type: "STOCK_IN", quantity: 5, costUnknown: true }, actor.id)).rejects.toThrow();
  });
});

describe("getInventoryOverviewStats / listLowStockItems — Dashboard Inventory Overview card", () => {
  it("aggregates total items, in/low/out-of-stock counts, distinct categories, and total value", async () => {
    const org = await makeOrg();
    const actor = await makeActor();

    await createInventoryItem(org.id, { name: "Rice", category: "Grains", unit: "kg", lowStockThreshold: 10, costPerUnit: 40 }, actor.id, 100, 40); // in stock
    await createInventoryItem(org.id, { name: "Oil", category: "Oils", unit: "ltr", lowStockThreshold: 20, costPerUnit: 150 }, actor.id, 15, 150); // low stock
    await createInventoryItem(org.id, { name: "Salt", category: "Grains", unit: "kg", costPerUnit: 20 }, actor.id, 0, 20); // out of stock, no threshold

    const stats = await getInventoryOverviewStats(org.id);
    expect(stats.totalItems).toBe(3);
    expect(stats.inStock).toBe(1);
    expect(stats.lowStock).toBe(1);
    expect(stats.outOfStock).toBe(1);
    expect(stats.expired).toBe(0);
    expect(stats.categories).toBe(2);
    expect(stats.totalValue).toBe(100 * 40 + 15 * 150 + 0 * 20);
  });

  it("expired counts only items whose expiryDate has already passed", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const yesterday = new Date(Date.now() - 86400000);
    const nextYear = new Date(Date.now() + 365 * 86400000);

    await createInventoryItem(org.id, { name: "Old Milk", category: "Dairy", unit: "ltr", expiryDate: yesterday }, actor.id, 5);
    await createInventoryItem(org.id, { name: "Fresh Milk", category: "Dairy", unit: "ltr", expiryDate: nextYear }, actor.id, 5);
    await createInventoryItem(org.id, { name: "Rice", category: "Grains", unit: "kg" }, actor.id, 5); // no expiry at all

    const stats = await getInventoryOverviewStats(org.id);
    expect(stats.expired).toBe(1);
  });

  it("listLowStockItems returns only items at or below their threshold, tenant-isolated", async () => {
    const org = await makeOrg();
    const actor = await makeActor();

    const low = await createInventoryItem(org.id, { name: "Butter", category: "Dairy", unit: "kg", lowStockThreshold: 5 }, actor.id, 5);
    await createInventoryItem(org.id, { name: "Cheese", category: "Dairy", unit: "kg", lowStockThreshold: 5 }, actor.id, 20);
    await createInventoryItem(org.id, { name: "Cream", category: "Dairy", unit: "kg" }, actor.id, 0); // no threshold set, excluded

    const lowStock = await listLowStockItems(org.id);
    expect(lowStock.map((i) => i.id)).toEqual([low.id]);
  });
});

describe("deleteInventoryItem — in-use guard (Chunk 9, EventRequiredInventory's onDelete: Restrict)", () => {
  it("rejects deleting an item required by a real Event, with a clear message, and changes nothing", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Rice", category: "Grains", unit: "kg" }, actor.id, 50);
    const eventType = await createEventType(org.id, { name: "Wedding" }, actor.id);
    const customer = await createCustomer(org.id, { name: "Asha Rao", phone: "9876543210" }, actor.id);
    await createEvent(
      org.id,
      {
        customerId: customer.id,
        eventTypeId: eventType.id,
        name: "Asha's Wedding",
        startDate: new Date(),
        endDate: new Date(),
        requiredInventory: [{ inventoryId: item.id, quantity: 10 }],
      },
      actor.id,
    );

    await expect(deleteInventoryItem(org.id, item.id, actor.id)).rejects.toThrow(InventoryInUseError);
    expect(await getInventoryItem(org.id, item.id)).not.toBeNull();
  });

  it("still allows deleting an item nothing requires", async () => {
    const org = await makeOrg();
    const actor = await makeActor();
    const item = await createInventoryItem(org.id, { name: "Sugar", category: "Grocery", unit: "kg" }, actor.id, 10);

    await deleteInventoryItem(org.id, item.id, actor.id);
    expect(await getInventoryItem(org.id, item.id)).toBeNull();
  });
});

describe("units abroad (W5 Task 4)", () => {
  const US = { countryCode: "US", measurementSystem: "US_CUSTOMARY" as const };
  const LOCKED = "This item already has stock or recipes, so its unit can't change. Add a new item instead.";
  const rice = { name: "Rice", category: "Grains & Cereals", unit: "lb" };

  it("checks the unit abroad and takes any in India, as before", async () => {
    const [us, india, actor] = [await makeOrg(US), await makeOrg(), await makeActor()];
    expect((await createInventoryItem(us.id, rice, actor.id)).unit).toBe("lb");
    await expect(createInventoryItem(us.id, { ...rice, name: "Oats", unit: "stone" }, actor.id)).rejects.toThrow("Choose a unit from the list.");
    expect((await createInventoryItem(india.id, { ...rice, unit: "tin" }, actor.id)).unit).toBe("tin");
  });

  it("locks the unit abroad once the item is used; other fields still save", async () => {
    const [us, actor] = [await makeOrg(US), await makeActor()];
    const used = await createInventoryItem(us.id, rice, actor.id, 40);
    await expect(updateInventoryItem(us.id, used.id, { ...rice, unit: "oz" }, actor.id)).rejects.toThrow(LOCKED);
    expect(await updateInventoryItem(us.id, used.id, { ...rice, name: "Long Rice" }, actor.id)).toMatchObject({ name: "Long Rice", unit: "lb" });
    const unused = await createInventoryItem(us.id, { ...rice, name: "Oats" }, actor.id);
    expect((await updateInventoryItem(us.id, unused.id, { ...rice, name: "Oats", unit: "oz" }, actor.id)).unit).toBe("oz");
    await expect(updateInventoryItem(us.id, unused.id, { ...rice, name: "Oats", unit: "stone" }, actor.id)).rejects.toThrow("Choose a unit from the list.");
  });

  it("counts a recipe line, a purchase order line and an order's needed item as use", async () => {
    const [us, other, actor] = [await makeOrg(US), await makeOrg(US), await makeActor()];
    const [a, b, c] = [await createInventoryItem(us.id, rice, actor.id), await createInventoryItem(us.id, { ...rice, name: "B" }, actor.id), await createInventoryItem(us.id, { ...rice, name: "C" }, actor.id)];
    for (const item of [a, b, c]) expect(await unitLocked(us.id, item.id)).toBe(false);
    const dish = await createMenuItem(us.id, { name: "Pilaf", foodType: "VEGETARIAN", price: 10 }, actor.id);
    await saveRecipe(us.id, dish.id, { yieldServings: 10, ingredients: [{ inventoryId: a.id, quantity: 2 }] }, actor.id);
    const supplier = await createSupplier(us.id, { name: "Farm" }, actor.id);
    await prisma.purchaseOrder.create({ data: { organizationId: us.id, supplierId: supplier.id, number: "PO-W5", items: { create: { inventoryId: b.id, quantity: 5, unitCost: 1 } } } });
    const customer = await createCustomer(us.id, { name: "Ann", phone: "+12125550123" }, actor.id);
    const eventType = await createEventType(us.id, { name: "Wedding" }, actor.id);
    const event = await createEvent(us.id, { customerId: customer.id, eventTypeId: eventType.id, startDate: new Date(Date.now() + 864e5), endDate: new Date(Date.now() + 9e7), guestCount: 10, name: "Party" }, actor.id);
    await prisma.eventRequiredInventory.create({ data: { eventId: event.id, inventoryId: c.id, quantity: 1 } });
    for (const item of [a, b, c]) expect(await unitLocked(us.id, item.id), item.name).toBe(true);
    expect(await unitLocked(other.id, a.id)).toBe(false);
  });

  it("locks the unit of an item with stock in India too (#200)", async () => {
    const [india, actor] = [await makeOrg(), await makeActor()];
    const item = await createInventoryItem(india.id, { ...rice, unit: "kg" }, actor.id, 100);
    expect(await unitLocked(india.id, item.id)).toBe(true);
    await expect(updateInventoryItem(india.id, item.id, { ...rice, unit: "g" }, actor.id)).rejects.toThrow("its unit can't change");
    const unused = await createInventoryItem(india.id, { ...rice, name: "Unused", unit: "kg" }, actor.id);
    expect((await updateInventoryItem(india.id, unused.id, { ...rice, name: "Unused", unit: "g" }, actor.id)).unit).toBe("g");
  });

  it("saves the cup weight abroad, refuses a bad one, and ignores it in India", async () => {
    const [us, india, actor] = [await makeOrg(US), await makeOrg(), await makeActor()];
    const cups = (i: { cupWeightGrams: unknown; cupWeightPer: string | null }) => [i.cupWeightGrams === null ? null : Number(i.cupWeightGrams), i.cupWeightPer];
    const flour = { ...rice, name: "Flour", cupWeight: { grams: 120, per: "cup" as const } };
    const item = await createInventoryItem(us.id, flour, actor.id);
    expect(cups(item)).toEqual([120, "cup"]);
    expect(cups(await updateInventoryItem(us.id, item.id, { ...rice, name: "Flour" }, actor.id))).toEqual([120, "cup"]); // left out = unchanged
    expect(cups(await updateInventoryItem(us.id, item.id, { ...flour, cupWeight: { grams: 8, per: "tbsp" } }, actor.id))).toEqual([8, "tbsp"]);
    for (const cupWeight of [{ grams: 0, per: "cup" }, { grams: -5, per: "cup" }, { grams: 0.0001, per: "cup" }, { grams: 1e8, per: "cup" }, { grams: NaN, per: "cup" }, { grams: 120, per: "pint" }])
      await expect(updateInventoryItem(us.id, item.id, { ...flour, cupWeight: cupWeight as never }, actor.id), JSON.stringify(cupWeight)).rejects.toThrow("Enter how many grams 1 cup or 1 tbsp weighs");
    expect(cups(await updateInventoryItem(us.id, item.id, { ...flour, cupWeight: null }, actor.id))).toEqual([null, null]);
    expect(cups(await createInventoryItem(us.id, { ...flour, name: "Cans", unit: "box" }, actor.id))).toEqual([null, null]); // a counted unit has no cup
    expect(cups(await createInventoryItem(india.id, { ...flour, unit: "kg" }, actor.id))).toEqual([null, null]);
  });
});
