import { describe, it, expect } from "vitest";
import { scaleQuantity, scaleRecipe, type RecipeLine } from "../recipe-math";

const line = (over: Partial<RecipeLine> = {}): RecipeLine => ({ inventoryId: "i", name: "Paneer", unit: "kg", quantity: 2, ...over });

describe("recipe maths", () => {
  it("scales linearly: 2 kg for 10 servings is 20 kg for 100", () => {
    expect(scaleQuantity(2, 10, 100)).toBe(20);
  });
  it("scales down and rounds to 3 places", () => {
    expect(scaleQuantity(1, 3, 1)).toBe(0.333);
  });
  it("zero servings need nothing", () => {
    expect(scaleQuantity(2, 10, 0)).toBe(0);
  });
  it("rejects a zero yield and negative servings", () => {
    expect(() => scaleQuantity(1, 0, 5)).toThrow();
    expect(() => scaleQuantity(1, 10, -1)).toThrow();
  });
  it("scaleRecipe adds `needed` per line", () => {
    const [a] = scaleRecipe([line()], 10, 50);
    expect(a.needed).toBe(10);
  });
});

import { enterableUnits, formLine, friendlyQuantity, recipeStockQuantity, toStockUnit } from "../recipe-math";
import { kitchenUnits } from "@platterly/contract/units";

describe("unit conversion for recipe quantities", () => {
  it("offers the small and big unit of a weight or volume, and only its own unit otherwise", () => {
    expect(enterableUnits("kg")).toEqual(["kg", "g"]);
    expect(enterableUnits("ltr")).toEqual(["ltr", "ml"]);
    expect(enterableUnits("pcs")).toEqual(["pcs"]);
  });
  it("converts 700 g of a kg item and 250 ml of a litre item", () => {
    expect(toStockUnit(700, "g", "kg")).toBe(0.7);
    expect(toStockUnit(250, "ml", "ltr")).toBe(0.25);
    expect(toStockUnit(2, "kg", "kg")).toBe(2);
    expect(toStockUnit(1500, "g", "g")).toBe(1500);
    expect(toStockUnit(3, "pcs", "pcs")).toBe(3);
  });
  it("shows a stored 0.7 kg as 700 g and leaves whole amounts alone", () => {
    expect(friendlyQuantity(0.7, "kg")).toEqual({ quantity: 700, unit: "g" });
    expect(friendlyQuantity(0.05, "ltr")).toEqual({ quantity: 50, unit: "ml" });
    expect(friendlyQuantity(2, "kg")).toEqual({ quantity: 2, unit: "kg" });
    expect(friendlyQuantity(0.5, "pcs")).toEqual({ quantity: 0.5, unit: "pcs" });
  });
});

describe("recipe units abroad (W5)", () => {
  const US = kitchenUnits({ countryCode: "US", measurementSystem: "US_CUSTOMARY" });
  const cup = { grams: 120, per: "cup" as const };

  it("offers only units that convert, cups by weight only with a cup weight", () => {
    expect(enterableUnits("lb", US)).toEqual(["lb", "oz", "kg", "g"]);
    expect(enterableUnits("lb", US, cup)).toEqual(expect.arrayContaining(["cup", "tbsp", "tsp"]));
    expect(enterableUnits("box", US)).toEqual(["box"]);
    expect(enterableUnits("tin", US)).toEqual(["tin"]);
    expect(enterableUnits("kg", kitchenUnits({}))).toEqual(["kg", "g"]);
  });

  it("converts, and refuses instead of keeping the number", () => {
    expect(toStockUnit(8, "oz", "lb", US)).toBe(0.5);
    expect(toStockUnit(1, "cup", "lb", US, cup)).toBe(0.265);
    expect(() => toStockUnit(1, "cup", "lb", US)).toThrow("That unit cannot be used for this item.");
  });

  it("shows small amounts in the small unit", () => {
    expect(friendlyQuantity(0.5, "lb", US)).toEqual({ quantity: 8, unit: "oz" });
    expect(friendlyQuantity(0.5, "gallon", US)).toEqual({ quantity: 64, unit: "fl oz" });
    expect(friendlyQuantity(0.7, "kg", US)).toEqual({ quantity: 700, unit: "g" });
    expect(friendlyQuantity(2, "lb", US)).toEqual({ quantity: 2, unit: "lb" });
    expect(friendlyQuantity(0.5, "box", US)).toEqual({ quantity: 0.5, unit: "box" });
  });

  it("uses what was typed while it converts, else the stored quantity", () => {
    const line = { quantity: 0.063, enteredQuantity: 1, enteredUnit: "oz", stockUnit: "lb", cup: null };
    expect(recipeStockQuantity(line, US)).toBe(0.0625);
    expect(recipeStockQuantity({ ...line, enteredUnit: "cup" }, US)).toBe(0.063);
    expect(recipeStockQuantity({ ...line, enteredQuantity: null, enteredUnit: null }, US)).toBe(0.063);
  });

  it("gives the form the typed amount while it converts, else the stock amount", () => {
    const row = { inventoryId: "i", quantity: "0.265", enteredQuantity: "1", enteredUnit: "cup", inventory: { unit: "lb", cupWeightGrams: "120", cupWeightPer: "cup" } };
    expect(formLine(row, US)).toEqual({ inventoryId: "i", quantity: "1", unit: "cup" });
    expect(formLine({ ...row, inventory: { unit: "lb", cupWeightGrams: null, cupWeightPer: null } }, US)).toEqual({ inventoryId: "i", quantity: "0.265" });
    expect(formLine({ ...row, enteredQuantity: null, enteredUnit: null }, kitchenUnits({}))).toEqual({ inventoryId: "i", quantity: "0.265" });
  });
});
