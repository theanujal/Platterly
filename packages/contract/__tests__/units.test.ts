import { describe, expect, it } from "vitest";
import { ALL_UNITS, convertUnit, INDIA_UNITS, kitchenUnits, suggestedUnit, unitsOffered, type KitchenUnits } from "@platterly/contract/units";

// W5 Task 1. The sizes and their sources are in packages/contract/src/units.ts.
const IN: KitchenUnits = { countryCode: "IN", measurementSystem: "METRIC" };
const US: KitchenUnits = { countryCode: "US", measurementSystem: "US_CUSTOMARY" };
const GB: KitchenUnits = { countryCode: "GB", measurementSystem: "METRIC" };
const CA: KitchenUnits = { countryCode: "CA", measurementSystem: "METRIC" };
const AU: KitchenUnits = { countryCode: "AU", measurementSystem: "METRIC" };

describe("unitsOffered", () => {
  it("India keeps today's 10 units, whatever the measurement system", () => {
    expect(INDIA_UNITS).toEqual(["kg", "g", "ltr", "ml", "pcs", "dozen", "box", "packet", "bag", "bottle"]);
    expect(unitsOffered(IN)).toEqual(INDIA_UNITS);
    expect(unitsOffered({ ...IN, measurementSystem: "US_CUSTOMARY" })).toEqual(INDIA_UNITS);
  });
  it("ALL_UNITS is India's 10, then the 9 new ones", () => {
    expect(ALL_UNITS).toEqual([...INDIA_UNITS, "lb", "oz", "gallon", "quart", "pint", "cup", "fl oz", "tbsp", "tsp"]);
  });
  it("the measurement system decides which units come first", () => {
    expect(unitsOffered(US)).toEqual(["lb", "oz", "gallon", "quart", "pint", "cup", "fl oz", "tbsp", "tsp", "kg", "g", "ltr", "ml", "pcs", "dozen", "box", "packet", "bag", "bottle"]);
    expect(unitsOffered(GB).slice(0, 5)).toEqual(["kg", "g", "ltr", "ml", "lb"]);
    expect([...unitsOffered(GB)].sort()).toEqual([...ALL_UNITS].sort());
  });
  it("Australia has no pint, quart, gallon or fl oz (decision 5)", () => {
    expect(unitsOffered(AU)).toEqual(["kg", "g", "ltr", "ml", "lb", "oz", "cup", "tbsp", "tsp", "pcs", "dozen", "box", "packet", "bag", "bottle"]);
  });
});

describe("convertUnit", () => {
  // The whole size table: 1 of each unit in ml.
  it.each([
    ["US", US, { tsp: 4.92892159375, tbsp: 14.78676478125, cup: 236.5882365, "fl oz": 29.5735295625, pint: 473.176473, quart: 946.352946, gallon: 3785.411784 }],
    ["GB", GB, { tsp: 5, tbsp: 15, cup: 250, "fl oz": 28.4130625, pint: 568.26125, quart: 1136.5225, gallon: 4546.09 }],
    ["CA", CA, { tsp: 5, tbsp: 15, cup: 250, "fl oz": 28.4130625, pint: 568.26125, quart: 1136.5225, gallon: 4546.09 }],
    ["AU", AU, { tsp: 5, tbsp: 20, cup: 250 }],
  ] as const)("%s volume sizes in ml", (_name, k, sizes) => {
    for (const [unit, ml] of Object.entries(sizes)) expect(convertUnit(1, unit, "ml", k), unit).toBeCloseTo(ml, 6);
  });
  it("weights", () => {
    expect(convertUnit(0.5, "lb", "oz", US)).toBeCloseTo(8, 6);
    expect(convertUnit(1, "lb", "kg", US)).toBeCloseTo(0.45359237, 6);
    expect(convertUnit(1, "oz", "g", AU)).toBeCloseTo(28.349523125, 6);
  });
  it("US measures divide evenly", () => {
    expect(convertUnit(1, "gallon", "cup", US)).toBeCloseTo(16, 6);
    expect(convertUnit(1, "cup", "tbsp", US)).toBeCloseTo(16, 6);
  });
  it("crosses weight and volume through the cup weight, both ways", () => {
    const flour = { grams: 120, per: "cup" } as const;
    expect(convertUnit(1, "cup", "g", US, flour)).toBeCloseTo(120, 6);
    expect(convertUnit(120, "g", "cup", US, flour)).toBeCloseTo(1, 6);
    expect(convertUnit(1, "cup", "g", US, { grams: 8, per: "tbsp" })).toBeCloseTo(128, 6);
    expect(convertUnit(1, "cup", "g", AU, { grams: 8, per: "tbsp" })).toBeCloseTo(100, 6);
  });
  it("is null when it cannot convert, never the number unchanged", () => {
    expect(convertUnit(1, "cup", "lb", US)).toBeNull();
    expect(convertUnit(1, "cup", "lb", US, { grams: 0, per: "cup" })).toBeNull();
    expect(convertUnit(1, "cup", "lb", US, { grams: NaN, per: "cup" })).toBeNull();
    expect(convertUnit(1, "lb", "pcs", US)).toBeNull();
    expect(convertUnit(1, "stone", "kg", GB)).toBeNull();
    expect(convertUnit(1, "constructor", "kg", GB)).toBeNull();
    expect(convertUnit(1, "gallon", "ltr", AU)).toBeNull();
    expect(convertUnit(1, "lb", "kg", IN)).toBeNull();
  });
  it("the same unit returns the quantity, counted and old free-typed units too", () => {
    expect(convertUnit(3, "pcs", "pcs", US)).toBe(3);
    expect(convertUnit(3, "tin", "tin", IN)).toBe(3);
  });
});

describe("suggestedUnit", () => {
  const all = (k: KitchenUnits, units: string[]) => units.map((u) => suggestedUnit(u, k));
  it("US customary", () => expect(all(US, ["kg", "g", "ltr", "ml", "box", "gallon"])).toEqual(["lb", "oz", "quart", "fl oz", "box", "gallon"]));
  it("India", () => expect(all(IN, ["lb", "oz", "gallon", "cup", "kg"])).toEqual(["kg", "g", "ltr", "ml", "kg"]));
  it("metric abroad keeps what the country offers", () => {
    expect(all(GB, ["kg", "quart"])).toEqual(["kg", "quart"]);
    expect(all(AU, ["gallon", "fl oz", "cup"])).toEqual(["ltr", "ml", "cup"]);
  });
  it("Australia on US customary never suggests a unit it does not offer", () => {
    expect(all({ ...AU, measurementSystem: "US_CUSTOMARY" }, ["kg", "ltr", "ml"])).toEqual(["lb", "ltr", "ml"]);
  });
});

describe("kitchenUnits", () => {
  it("reads the organization row", () => {
    expect(kitchenUnits({ countryCode: "US", measurementSystem: "US_CUSTOMARY" })).toEqual(US);
    expect(kitchenUnits({ countryCode: "CA", measurementSystem: "METRIC" })).toEqual(CA);
  });
  it("is India and metric when missing or unknown", () => {
    expect(kitchenUnits({})).toEqual(IN);
    expect(kitchenUnits({ countryCode: "ZZ", measurementSystem: "stones" })).toEqual(IN);
  });
});
