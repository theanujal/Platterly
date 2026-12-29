import { RULES, validateInput, checkMoney } from "@/lib/validation";
import "server-only";
import { sharedOrAt } from "@/modules/locations/scope";
import { prisma, prismaWithDeleted } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import { valueStock } from "./valuation";
import { defaultTracksExpiry, checkUnitCost, checkQuantityPrecision } from "@/modules/purchasing/receipt-rules";
import { consumeStock, createBatch, isExpired, isExpiringSoon, todayDate } from "./batches";
import type { InventoryTransactionType } from "@/generated/prisma/enums";
import { unitsOffered, type CupWeight, type KitchenUnits } from "@platterly/contract/units";
import { getKitchenUnits } from "@/lib/units/kitchen-units";
import { COUNTED_UNITS } from "./options";
import { Prisma } from "@/generated/prisma/client";
import { mergeAllergens, parseAllergenSet, type AllergenSet } from "@platterly/contract/allergens";
import { allergensOn } from "@/modules/allergens/settings";

export interface InventoryItemInput {
  name: string;
  category: string;
  description?: string;
  image?: string | null;
  unit: string;
  lowStockThreshold?: number;
  costPerUnit?: number;
  storageLocation?: string;
  /** A pick from the supplier list. */
  supplierId?: string | null;
  /** Chunk 23: the location holding this item. Null = shared by every location; undefined = leave as it is. */
  kitchenId?: string | null;
  expiryDate?: Date;
  /** Whether new batches must carry an expiry date. On create, left out = the category's default; on update, left out = unchanged. */
  tracksExpiry?: boolean;
  /** Kitchens abroad only (W5): what 1 cup or 1 tbsp of this weighs. Null = none; undefined = leave as it is. Ignored in India. */
  cupWeight?: CupWeight | null;
  /** What it contains and may contain (W6b). Null = not checked; undefined = leave as it is. Ignored while the kitchen has allergens off. */
  allergens?: AllergenSet | null;
}

export interface StockTransactionInput {
  type: InventoryTransactionType;
  /** Positive magnitude for STOCK_IN/STOCK_OUT; a signed delta for ADJUSTMENT. */
  quantity: number;
  note?: string;
  /**
   * Stock In only: the batch it starts. A Stock In must say what it cost: `unitCost` (0 = free, with `costNote`), or
   * `costUnknown: true`. The item's own cost is never copied in. A positive Adjustment starts a batch with an unknown cost.
   */
  unitCost?: number | null;
  costUnknown?: boolean;
  costNote?: string | null;
  /** Required for Stock In and positive Adjustment when the item tracks expiry. Must not already be past. */
  expiryDate?: Date | null;
  lotNumber?: string | null;
}

async function assertSupplier(organizationId: string, supplierId?: string | null) {
  if (supplierId) await prisma.supplier.findFirstOrThrow({ where: { id: supplierId, organizationId }, select: { id: true } });
}

async function assertLocation(organizationId: string, kitchenId?: string | null) {
  if (kitchenId) await prisma.kitchen.findFirstOrThrow({ where: { id: kitchenId, organizationId }, select: { id: true } });
}

export class InventoryNameTakenError extends Error {}

/**
 * Item names are unique per business and location slot, ignoring case (AJ, 2026-10-10): the same ingredient can be
 * stocked separately at two locations, but not twice in one place. A shared item (null location) is its own slot.
 * `exceptId` lets an item keep its own name.
 */
async function assertNameFree(organizationId: string, name: string, kitchenId: string | null, exceptId?: string) {
  const clash = await prisma.inventory.findFirst({
    where: { organizationId, kitchenId, name: { equals: name.trim(), mode: "insensitive" }, id: exceptId ? { not: exceptId } : undefined },
    select: { id: true },
  });
  if (clash) throw new InventoryNameTakenError(`An inventory item named "${name.trim()}" already exists here.`);
}

/** Abroad an item's unit must be on the kitchen's list. India keeps taking any text: older items hold free-typed units. */
function assertUnitOffered(unit: string, k: KitchenUnits) {
  if (k.countryCode !== "IN" && !unitsOffered(k).includes(unit)) throw new Error("Choose a unit from the list.");
}

/** The two cup-weight columns to write; none for India or when the caller left it out. An item counted in pieces has no cup. */
function cupWeightData(input: InventoryItemInput, k: KitchenUnits) {
  if (k.countryCode === "IN" || input.cupWeight === undefined) return {};
  if (input.cupWeight === null || COUNTED_UNITS.includes(input.unit)) return { cupWeightGrams: null, cupWeightPer: null };
  const { grams, per } = input.cupWeight;
  // The column holds 3 decimals and up to 7 digits before them.
  if (!(grams >= 0.001 && grams <= 9_999_999) || (per !== "cup" && per !== "tbsp")) throw new Error("Enter how many grams 1 cup or 1 tbsp weighs, more than zero.");
  return { cupWeightGrams: grams, cupWeightPer: per };
}

/** The two allergen columns to write. The date moves only when the list itself changes, so saving another field never looks like a new check. */
async function allergenData(organizationId: string, input: InventoryItemInput, saved: unknown) {
  if (input.allergens === undefined || !(await allergensOn(organizationId))) return {};
  if (input.allergens === null) return { allergens: Prisma.DbNull, allergensCheckedAt: null };
  const next = mergeAllergens(input.allergens);
  const current = parseAllergenSet(saved);
  return current && JSON.stringify(current) === JSON.stringify(next) ? {} : { allergens: next, allergensCheckedAt: new Date() };
}

/**
 * The items whose unit can no longer change: one with a stock movement, a recipe line, a purchase order line or an order that
 * needs it, because those quantities were written in that unit. India too since #200.
 */
export async function lockedUnitIds(organizationId: string, id?: string): Promise<Set<string>> {
  const used = await prisma.inventory.findMany({
    where: { id, organizationId, OR: [{ transactions: { some: {} } }, { recipeIngredients: { some: {} } }, { purchaseOrderItems: { some: {} } }, { requiredByEvents: { some: {} } }] },
    select: { id: true },
  });
  return new Set(used.map((i) => i.id));
}

export const unitLocked = async (organizationId: string, inventoryId: string): Promise<boolean> => (await lockedUnitIds(organizationId, inventoryId)).has(inventoryId);

/** Opening stock is created here as a real STOCK_IN ledger entry, not a bare column write — the ledger stays the one source of truth for every stock change. */
export async function createInventoryItem(
  organizationId: string,
  input: InventoryItemInput,
  actorUserId: string,
  openingStock?: number,
  /** The cost the person confirmed for the opening stock. Left out = unknown; the item's own cost is not used. */
  openingCost?: number | null,
) {
  validateInput(input, RULES.inventoryItem);
  await assertSupplier(organizationId, input.supplierId);
  await assertLocation(organizationId, input.kitchenId);
  checkMoney(openingStock, "opening stock", { max: 1_000_000_000 });
  await assertNameFree(organizationId, input.name, input.kitchenId ?? null);
  const units = await getKitchenUnits(organizationId);
  assertUnitOffered(input.unit, units);
  const cupWeight = cupWeightData(input, units);
  const allergens = await allergenData(organizationId, input, null);
  const item = await prisma.$transaction(async (tx) => {
    const created = await tx.inventory.create({
      data: {
        organizationId,
        name: input.name,
        category: input.category,
        description: input.description,
        image: input.image,
        unit: input.unit,
        lowStockThreshold: input.lowStockThreshold,
        costPerUnit: input.costPerUnit,
        storageLocation: input.storageLocation,
        supplierId: input.supplierId ?? null,
        kitchenId: input.kitchenId ?? null,
        expiryDate: input.expiryDate,
        tracksExpiry: input.tracksExpiry ?? defaultTracksExpiry(input.category),
        ...cupWeight,
        ...allergens,
      },
    });

    if (openingStock && openingStock > 0) {
      // Opening stock is an OPENING batch: its cost is the one the person confirmed (unknown otherwise, never the item's own cost), no received date.
      await createBatch(tx, { organizationId, inventoryId: created.id, source: "OPENING", quantity: openingStock, unitCost: openingCost ?? null, expiryDate: input.expiryDate ?? null });
      await tx.inventoryTransaction.create({
        data: {
          inventoryId: created.id,
          type: "STOCK_IN",
          quantity: openingStock,
          note: "Opening stock",
          actorUserId,
        },
      });
    }

    return tx.inventory.findUniqueOrThrow({ where: { id: created.id } });
  });

  await audit({
    organizationId,
    actorUserId,
    action: "inventory.create",
    recordType: "Inventory",
    recordId: item.id,
    after: JSON.parse(JSON.stringify(item)),
  });

  return item;
}

/** Metadata only — stock count changes always go through `recordStockTransaction`, never a direct field edit. */
export async function updateInventoryItem(
  organizationId: string,
  id: string,
  input: InventoryItemInput,
  actorUserId: string,
) {
  validateInput(input, RULES.inventoryItem);
  await assertSupplier(organizationId, input.supplierId);
  await assertLocation(organizationId, input.kitchenId);
  const before = await prisma.inventory.findFirstOrThrow({ where: { id, organizationId } });
  await assertNameFree(organizationId, input.name, input.kitchenId !== undefined ? input.kitchenId : before.kitchenId, id);
  const units = await getKitchenUnits(organizationId);
  if (input.unit !== before.unit) {
    assertUnitOffered(input.unit, units);
    if (await unitLocked(organizationId, id)) throw new Error("This item already has stock or recipes, so its unit can't change. Add a new item instead.");
  }
  const cupWeight = cupWeightData(input, units);
  const allergens = await allergenData(organizationId, input, before.allergens);

  const after = await prisma.inventory.update({
    where: { id },
    data: {
      name: input.name,
      category: input.category,
      description: input.description,
      image: input.image,
      unit: input.unit,
      lowStockThreshold: input.lowStockThreshold,
      costPerUnit: input.costPerUnit,
      storageLocation: input.storageLocation,
      supplierId: input.supplierId ?? null,
      ...(input.kitchenId !== undefined ? { kitchenId: input.kitchenId } : {}),
      expiryDate: input.expiryDate,
      ...(input.tracksExpiry !== undefined ? { tracksExpiry: input.tracksExpiry } : {}),
      ...cupWeight,
      ...allergens,
    },
  });

  await audit({
    organizationId,
    actorUserId,
    action: "inventory.update",
    recordType: "Inventory",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
    after: JSON.parse(JSON.stringify(after)),
  });

  return after;
}

/**
 * Hard delete — InventoryTransaction cascades (DB-level onDelete: Cascade).
 * Now referenced by Event (Chunk 9, via EventRequiredInventory's
 * onDelete: Restrict) once an Event actually requires this item — checked
 * explicitly up front, same pre-check convention as event-type.ts's
 * EventTypeInUseError.
 */
export class InventoryInUseError extends Error {}

export async function deleteInventoryItem(organizationId: string, id: string, actorUserId: string) {
  const before = await prisma.inventory.findFirstOrThrow({ where: { id, organizationId } });

  // Deleted orders count too: they still need the item if recalled (#220).
  const eventCount = await prismaWithDeleted.eventRequiredInventory.count({ where: { inventoryId: id } });
  if (eventCount > 0) {
    throw new InventoryInUseError(`"${before.name}" is required by ${eventCount} Event(s) and can't be deleted.`);
  }

  const recipeCount = await prisma.recipeIngredient.count({ where: { inventoryId: id } });
  if (recipeCount > 0) {
    throw new InventoryInUseError(`"${before.name}" is an ingredient in ${recipeCount} recipe(s) and can't be deleted.`);
  }

  await prisma.inventory.delete({ where: { id } });

  await audit({
    organizationId,
    actorUserId,
    action: "inventory.delete",
    recordType: "Inventory",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
  });
}

/** With a `locationId`, that location's items plus the ones shared by every location (no location set). */
export async function listInventoryItems(organizationId: string, locationId?: string | null) {
  const where = locationId ? { organizationId, OR: [{ kitchenId: null }, { kitchenId: locationId }] } : { organizationId };
  return prisma.inventory.findMany({ where, orderBy: { name: "asc" }, include: { supplier: { select: { name: true } } } });
}

export async function getInventoryItem(organizationId: string, id: string) {
  return prisma.inventory.findFirst({
    where: { id, organizationId },
    include: { transactions: { orderBy: { createdAt: "desc" }, take: 20 } },
  });
}

/**
 * Stock In/Out/Adjustment math, kept in one place so it's the only code path
 * that ever moves `stockCount` (Verify line from `dev plans/chunk-07-inventory-basic.md`
 * Group 7.1). STOCK_IN/STOCK_OUT quantities must be positive; ADJUSTMENT can
 * be a positive or negative delta (found extra stock vs. wastage/spoilage
 * correction). No transaction may take stock below zero.
 */
export async function recordStockTransaction(
  organizationId: string,
  inventoryId: string,
  input: StockTransactionInput,
  actorUserId: string,
) {
  if (input.type !== "ADJUSTMENT" && input.quantity <= 0) {
    throw new Error("Quantity must be greater than zero for Stock In / Stock Out.");
  }
  if (input.type === "ADJUSTMENT" && input.quantity === 0) {
    throw new Error("Adjustment quantity cannot be zero.");
  }

  const result = await prisma.$transaction(async (tx) => {
    const item = await tx.inventory.findFirstOrThrow({ where: { id: inventoryId, organizationId }, select: { id: true, name: true, tracksExpiry: true } });
    checkQuantityPrecision(item.name, input.quantity);
    const startsBatch = input.type === "STOCK_IN" || (input.type === "ADJUSTMENT" && input.quantity > 0);

    // A new batch: what it cost (or that it is unknown) and, for an item that tracks expiry, when it expires.
    let unitCost: number | null = null;
    if (input.type === "STOCK_IN") {
      if (input.costUnknown) unitCost = null;
      else if (input.unitCost === undefined || input.unitCost === null) throw new Error("Enter the unit cost, or mark the cost as unknown.");
      else {
        checkUnitCost(item.name, input.unitCost, input.costNote);
        unitCost = input.unitCost;
      }
    }
    if (startsBatch) {
      if (input.lotNumber && input.lotNumber.length > 60) throw new Error("The lot number is too long (at most 60 characters).");
      if (input.expiryDate) {
        if (Number.isNaN(input.expiryDate.getTime())) throw new Error("Enter a valid expiry date.");
        if (input.expiryDate.getTime() < todayDate().getTime()) throw new Error("This stock has already expired, so it cannot be added.");
      } else if (item.tracksExpiry) throw new Error(`Enter an expiry date for ${item.name} (it tracks expiry).`);
    }

    // The ledger row first: the batch slices it took from (or created) hang off it.
    const transaction = await tx.inventoryTransaction.create({
      data: {
        inventoryId,
        type: input.type,
        quantity: input.quantity,
        note: input.note,
        actorUserId,
      },
    });
    // Stock Out takes the oldest usable batches (FIFO) and refuses to touch expired or quarantined stock; a negative
    // adjustment is a write-off, so it takes those first. Stock In and a positive adjustment start a batch.
    if (input.type === "STOCK_OUT") await consumeStock(tx, { inventoryId, quantity: input.quantity, transactionId: transaction.id });
    else if (input.type === "ADJUSTMENT" && input.quantity < 0) await consumeStock(tx, { inventoryId, quantity: -input.quantity, transactionId: transaction.id, includeUnusable: true });
    else {
      const batch = await createBatch(tx, { organizationId, inventoryId, source: input.type === "STOCK_IN" ? "STOCK_IN" : "ADJUSTMENT", quantity: input.quantity, unitCost, receivedDate: todayDate(), expiryDate: input.expiryDate ?? null, lotNumber: input.lotNumber, costNote: input.costNote });
      await tx.stockAllocation.create({ data: { transactionId: transaction.id, batchId: batch.id, quantity: input.quantity, unitCost } });
    }

    const updated = await tx.inventory.findUniqueOrThrow({ where: { id: inventoryId } });
    return { item: updated, transaction };
  });

  await audit({
    organizationId,
    actorUserId,
    action: "inventory.stock_transaction",
    recordType: "InventoryTransaction",
    recordId: result.transaction.id,
    after: JSON.parse(JSON.stringify(result.transaction)),
  });

  return result;
}

/** Feeds the Dashboard's Inventory Overview card (Chunk 5 placeholder, wired for real here). */
export async function getInventoryOverviewStats(organizationId: string, locationId?: string | null) {
  const where = { organizationId, ...sharedOrAt(locationId) };
  const [items, batches, valuation] = await Promise.all([
    prisma.inventory.findMany({ where, select: { category: true, stockCount: true, lowStockThreshold: true } }),
    prisma.stockBatch.findMany({ where: { organizationId, remainingQuantity: { gt: 0 }, inventory: { ...where, tracksExpiry: true } }, select: { inventoryId: true, expiryDate: true } }),
    valueStock(organizationId, sharedOrAt(locationId)),
  ]);

  // Expiry is per batch and only for items that track it: an item has expired stock when a batch with stock left is past its date, and expires soon when one is about to be.
  const today = todayDate();
  const expiredItems = new Set<string>();
  const soonItems = new Set<string>();
  for (const b of batches) {
    if (isExpired(b.expiryDate, today)) expiredItems.add(b.inventoryId);
    else if (isExpiringSoon(b.expiryDate, today)) soonItems.add(b.inventoryId);
  }

  let inStock = 0;
  let lowStock = 0;
  let outOfStock = 0;
  const categories = new Set<string>();

  for (const item of items) {
    categories.add(item.category);
    const stock = Number(item.stockCount);
    const threshold = item.lowStockThreshold !== null ? Number(item.lowStockThreshold) : null;
    if (stock <= 0) outOfStock += 1;
    else if (threshold !== null && stock <= threshold) lowStock += 1;
    else inStock += 1;
  }

  return {
    totalItems: items.length,
    inStock,
    lowStock,
    outOfStock,
    expired: expiredItems.size,
    expiringSoon: soonItems.size,
    categories: categories.size,
    /** Value of the stock whose cost is known (batch cost x remaining); see `valuationIncomplete`. */
    totalValue: valuation.totalValue,
    itemsWithUnknownCost: valuation.itemsWithUnknownCost,
    valuationIncomplete: valuation.incomplete,
  };
}

/** Low-stock flag, per the chunk plan's "low-stock flag feeding the dashboard Inventory Overview card". */
export async function listLowStockItems(organizationId: string, locationId?: string | null) {
  const items = await prisma.inventory.findMany({
    where: { organizationId, ...sharedOrAt(locationId), lowStockThreshold: { not: null } },
    orderBy: { name: "asc" },
  });
  return items.filter((item) => Number(item.stockCount) <= Number(item.lowStockThreshold));
}
