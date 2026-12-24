import { convertUnit, unitsOffered, type CupWeight, type KitchenUnits } from "@platterly/contract/units";

/** Pure recipe maths — no database, so the UI preview and the server share one rule. */

export interface RecipeLine {
  inventoryId: string;
  name: string;
  unit: string;
  /** Quantity needed to make `yieldServings` servings. */
  quantity: number;
}

/** Quantity of one ingredient needed for `servings`, rounded to 3 places (the column's precision). */
export function scaleQuantity(quantity: number, yieldServings: number, servings: number): number {
  if (yieldServings <= 0) throw new Error("Recipe yield must be greater than zero.");
  if (servings < 0) throw new Error("Servings cannot be negative.");
  return Math.round(((quantity * servings) / yieldServings) * 1000) / 1000;
}

export function scaleRecipe(lines: RecipeLine[], yieldServings: number, servings: number) {
  return lines.map((line) => ({ ...line, needed: scaleQuantity(line.quantity, yieldServings, servings) }));
}

// Recipe cost is not computed here: it comes from the batches the ingredients would be taken from (recipe-cost-math.ts).

// Weights and volumes can be entered in the small unit while stock is kept in the big one (700 g of a kg item).
const UNIT_FAMILIES: Record<string, { base: string; factor: number }> = {
  kg: { base: "kg", factor: 1 },
  g: { base: "kg", factor: 0.001 },
  ltr: { base: "ltr", factor: 1 },
  ml: { base: "ltr", factor: 0.001 },
};

// Kitchens abroad (W5) convert through packages/contract/src/units.ts; India, or no `k`, keeps the family rule above.
const isAbroad = (k?: KitchenUnits): k is KitchenUnits => k !== undefined && k.countryCode !== "IN";

/** The units a quantity can be entered in for an item stocked in `stockUnit`: kg or g, ltr or ml, otherwise only its own unit. Abroad, every unit that converts. */
export function enterableUnits(stockUnit: string, k?: KitchenUnits, cup?: CupWeight | null): string[] {
  if (isAbroad(k)) {
    const units = unitsOffered(k).filter((u) => convertUnit(1, u, stockUnit, k, cup) !== null);
    return units.includes(stockUnit) ? units : [stockUnit, ...units];
  }
  const family = UNIT_FAMILIES[stockUnit];
  if (!family) return [stockUnit];
  return Object.keys(UNIT_FAMILIES).filter((u) => UNIT_FAMILIES[u].base === family.base);
}

/** A quantity entered in `unit` expressed in the item's stock unit, rounded to the column's 3 places. Abroad it throws when the unit does not convert. */
export function toStockUnit(quantity: number, unit: string, stockUnit: string, k?: KitchenUnits, cup?: CupWeight | null): number {
  if (isAbroad(k)) {
    const converted = convertUnit(quantity, unit, stockUnit, k, cup);
    if (converted === null) throw new Error("That unit cannot be used for this item.");
    return Math.round(converted * 1000) / 1000;
  }
  const from = UNIT_FAMILIES[unit];
  const to = UNIT_FAMILIES[stockUnit];
  if (!from || !to || from.base !== to.base) return quantity;
  return Math.round(((quantity * from.factor) / to.factor) * 1000) / 1000;
}

const SMALL_UNIT: Record<string, string> = { kg: "g", ltr: "ml", lb: "oz", gallon: "fl oz", quart: "fl oz", pint: "fl oz" };

/** A stored stock-unit quantity shown the way a cook says it: 0.7 kg becomes 700 g, 2 kg stays 2 kg. */
export function friendlyQuantity(quantity: number, stockUnit: string, k?: KitchenUnits): { quantity: number; unit: string } {
  if (isAbroad(k)) {
    const small = SMALL_UNIT[stockUnit];
    const converted = small && quantity > 0 && quantity < 1 ? convertUnit(quantity, stockUnit, small, k) : null;
    return converted === null ? { quantity, unit: stockUnit } : { quantity: Math.round(converted * 100) / 100, unit: small };
  }
  const family = UNIT_FAMILIES[stockUnit];
  const small = family && Object.keys(UNIT_FAMILIES).find((u) => u !== family.base && UNIT_FAMILIES[u].base === family.base);
  if (family && stockUnit === family.base && small && quantity > 0 && quantity < 1) {
    return { quantity: Math.round(quantity * 1000 * 1000) / 1000, unit: small };
  }
  return { quantity, unit: stockUnit };
}

/** A recipe line as the database returns it (its numbers may be Decimals). */
interface StoredLine {
  quantity: unknown;
  enteredQuantity: unknown;
  enteredUnit: string | null;
  inventory: { unit: string; cupWeightGrams: unknown; cupWeightPer: string | null };
}

export const cupWeightOf = (item: { cupWeightGrams: unknown; cupWeightPer: string | null }): CupWeight | null =>
  item.cupWeightGrams === null ? null : { grams: Number(item.cupWeightGrams), per: item.cupWeightPer === "tbsp" ? "tbsp" : "cup" };

const typedInStockUnit = (line: { enteredQuantity: number | null; enteredUnit: string | null; stockUnit: string; cup: CupWeight | null }, k: KitchenUnits) =>
  !isAbroad(k) || line.enteredQuantity === null || line.enteredUnit === null ? null : convertUnit(line.enteredQuantity, line.enteredUnit, line.stockUnit, k, line.cup);

/** What a line needs in the item's stock unit, not rounded: worked out from what was typed, or the stored quantity when nothing was typed or it no longer converts (its cup weight was removed). */
export const recipeStockQuantity = (line: { quantity: number; enteredQuantity: number | null; enteredUnit: string | null; stockUnit: string; cup: CupWeight | null }, k: KitchenUnits): number =>
  typedInStockUnit(line, k) ?? line.quantity;

const plainLine = (i: StoredLine) => ({
  quantity: Number(i.quantity),
  enteredQuantity: i.enteredQuantity === null ? null : Number(i.enteredQuantity),
  enteredUnit: i.enteredUnit,
  stockUnit: i.inventory.unit,
  cup: cupWeightOf(i.inventory),
});

/** `recipeStockQuantity` for a database row: every reader of a recipe's quantities (production, cost) uses this. */
export const storedLineQuantity = (i: StoredLine, k: KitchenUnits): number => recipeStockQuantity(plainLine(i), k);

/** What was typed for a line, while it still converts; otherwise undefined and the stock quantity stands. */
export function typedAmount(i: StoredLine, k: KitchenUnits): { quantity: number; unit: string } | undefined {
  const line = plainLine(i);
  return typedInStockUnit(line, k) === null ? undefined : { quantity: line.enteredQuantity!, unit: line.enteredUnit! };
}

/** A saved line as the recipe form edits it. Without a `unit` the quantity is in the stock unit. */
export function formLine(i: StoredLine & { inventoryId: string }, k: KitchenUnits): { inventoryId: string; quantity: string; unit?: string } {
  const typed = typedAmount(i, k);
  return typed ? { inventoryId: i.inventoryId, quantity: String(typed.quantity), unit: typed.unit } : { inventoryId: i.inventoryId, quantity: String(i.quantity) };
}
