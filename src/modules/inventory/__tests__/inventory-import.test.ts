import { describe, it, expect } from "vitest";
import { toXlsx } from "@/lib/export/tabular";
import { parseXlsx } from "@/lib/import/read-table";
import { ALL_UNITS, kitchenUnits, unitsOffered } from "@platterly/contract/units";
import { buildInventoryTemplate } from "../import/import";
import { ALL_UNIT_OPTIONS, normalizeCategory, normalizeUnit } from "../options";
import { mapColumns, parseInventoryRows, TEMPLATE_COLUMNS } from "../import/inventory-rows";

describe("unit and category normalizing", () => {
  it("maps common spellings to the stored unit", () => {
    expect(normalizeUnit("Kilogram (kg)")).toBe("kg");
    expect(normalizeUnit(" KGS ")).toBe("kg");
    expect(normalizeUnit("Litre")).toBe("ltr");
    expect(normalizeUnit("pieces")).toBe("pcs");
    expect(normalizeUnit("Liter (ltr)")).toBe("ltr");
    expect(normalizeUnit("pkt")).toBe("packet");
    expect(normalizeUnit("bushel")).toBeNull();
  });

  it("knows only India's units unless the caller allows more (W5)", () => {
    for (const raw of ["lb", "Pounds", "oz", "cup", "Pound (lb)"]) expect(normalizeUnit(raw), raw).toBeNull();
    const spellings: Record<string, string[]> = {
      lb: ["lb", "LBS", "Pounds", "pound"],
      oz: ["oz", "ounces", "Ounce"],
      "fl oz": ["fl oz", "Fl. Oz.", "fluid ounce", "Fluid Ounces"],
      gallon: ["gal", "gallons"],
      quart: ["qt", "quarts"],
      pint: ["pt", "pints"],
      cup: ["cups"],
      tbsp: ["tbsp", "tablespoons"],
      tsp: ["tsp", "teaspoon"],
      kg: ["KGS"],
    };
    for (const [unit, raws] of Object.entries(spellings)) for (const raw of raws) expect(normalizeUnit(raw, ALL_UNITS), raw).toBe(unit);
    for (const o of ALL_UNIT_OPTIONS) expect(normalizeUnit(o.label, ALL_UNITS), o.label).toBe(o.value);
    expect(normalizeUnit("t", ALL_UNITS)).toBeNull(); // could mean either spoon
  });

  it("matches a category ignoring case and '&' / 'and'", () => {
    expect(normalizeCategory("grains and cereals")).toBe("Grains & Cereals");
    expect(normalizeCategory("DAIRY")).toBe("Dairy");
    expect(normalizeCategory("Gadgets")).toBeNull();
  });
});

describe("parseInventoryRows", () => {
  it("maps the template columns and aliases", () => {
    expect(mapColumns(TEMPLATE_COLUMNS)).toEqual({ name: 0, category: 1, unit: 2, cost: 3, openingStock: 4, lowStock: 5, storage: 6 });
    expect(mapColumns(["Ingredient", "UOM", "Rate", "Qty"])).toEqual({ name: 0, unit: 1, cost: 2, openingStock: 3 });
  });

  it("returns valid rows, reports bad ones with their sheet row number, ignores blank lines", () => {
    const { rows, errors } = parseInventoryRows([
      TEMPLATE_COLUMNS,
      ["Basmati Rice", "grains and cereals", "Kilogram (kg)", "₹1,095.50", "25", "10", "Dry store"],
      ["Paneer", "Dairy", "kg", "", "", "", ""],
      ["", "Dairy", "kg", "", "", "", ""],
      ["Mystery", "Dairy", "bushel", "", "", "", ""],
      ["Salt", "Gadgets", "kg", "", "", "", ""],
      ["Oil", "Oils & Ghee", "ltr", "abc", "", "", ""],
      ["Flour", "Flours", "kg", "", "-5", "", ""],
      ["", "", "", "", "", "", ""],
      ["Sugar", "", "kg", "", "", "", ""],
    ]);
    expect(rows.map((r) => [r.row, r.name, r.category, r.unit, r.costPerUnit, r.openingStock, r.lowStockThreshold, r.storageLocation])).toEqual([
      [2, "Basmati Rice", "Grains & Cereals", "kg", 1095.5, 25, 10, "Dry store"],
      [3, "Paneer", "Dairy", "kg", undefined, undefined, undefined, undefined],
      [10, "Sugar", "Other", "kg", undefined, undefined, undefined, undefined],
    ]);
    expect(errors.map((e) => e.row)).toEqual([4, 5, 6, 7, 8]);
  });

  it("reads the units used abroad only for a kitchen abroad (W5)", () => {
    const table = [TEMPLATE_COLUMNS, ...["LBS", "Pounds", "Fl. Oz.", "gal", "oz", "stone"].map((unit, i) => [`Item ${i}`, "Dairy", unit, "", "", "", ""])];
    const us = unitsOffered(kitchenUnits({ countryCode: "US", measurementSystem: "US_CUSTOMARY" }));
    const abroad = parseInventoryRows(table, us);
    expect(abroad.rows.map((r) => r.unit)).toEqual(["lb", "lb", "fl oz", "gallon", "oz"]);
    expect(abroad.errors).toEqual([{ row: 7, name: "Item 5", reason: `Unit must be one of: ${us.join(", ")}.` }]);
    const india = parseInventoryRows(table);
    expect(india.rows).toEqual([]);
    expect(india.errors[0].reason).toBe("Unit must be one of: kg, g, ltr, ml, pcs, dozen, box, packet, bag, bottle.");
  });

  it("keeps India's template as it was and writes lb in the US one (W5)", () => {
    const rows = (unit: string) => [["Basmati Rice", "Grains & Cereals", unit, 95, 25, 10, "Dry store"], ["Paneer", "Dairy", unit, 320, null, null, "Cold room"]];
    const xlsx = (unit: string) => toXlsx([{ title: "Inventory Items", columns: TEMPLATE_COLUMNS, rows: rows(unit) }]);
    const us = kitchenUnits({ countryCode: "US", measurementSystem: "US_CUSTOMARY" });
    expect(buildInventoryTemplate("csv")).toMatchInlineSnapshot(`
      "﻿Item Name,Category,Unit,Purchase Price,Opening Stock,Low Stock Alert,Storage Location
      Basmati Rice,Grains & Cereals,kg,95,25,10,Dry store
      Paneer,Dairy,kg,320,,,Cold room
      "
    `);
    expect(buildInventoryTemplate("csv", kitchenUnits({}))).toBe(buildInventoryTemplate("csv"));
    expect(parseXlsx(buildInventoryTemplate("xlsx") as Uint8Array)).toEqual(parseXlsx(xlsx("kg")));
    expect(parseXlsx(buildInventoryTemplate("xlsx", us) as Uint8Array)).toEqual(parseXlsx(xlsx("lb")));
  });

  it("reads costs written with any of the five currencies (W4)", () => {
    const costs = ["CA$12.50", "A$ 9", "£1,200", "$1,200.00", "₹1,200"];
    const { rows, errors } = parseInventoryRows([TEMPLATE_COLUMNS, ...costs.map((cost, i) => [`Item ${i}`, "Dairy", "kg", cost, "", "", ""])]);
    expect(errors).toEqual([]);
    expect(rows.map((r) => r.costPerUnit)).toEqual([12.5, 9, 1200, 1200, 1200]);
  });

  it("rejects numbers too large for the database columns", () => {
    const { rows, errors } = parseInventoryRows([TEMPLATE_COLUMNS, ["Rice", "Dairy", "kg", "999999999999", "", "", ""]]);
    expect(rows).toEqual([]);
    expect(errors[0].reason).toMatch(/too large/);
  });

  it("asks for the missing required columns", () => {
    expect(parseInventoryRows([["Category", "Price"]]).missingColumns).toEqual(["Item Name", "Unit"]);
  });

  it("reads back a file written like the template", () => {
    const table = parseXlsx(toXlsx([{ title: "Inventory Items", columns: TEMPLATE_COLUMNS, rows: [["Basmati Rice", "Grains & Cereals", "kg", 95, 25, 10, "Dry store"], ["Paneer", "Dairy", "kg", 320, null, null, "Cold room"]] }]));
    const { rows, errors } = parseInventoryRows(table);
    expect(errors).toEqual([]);
    expect(rows.map((r) => [r.name, r.openingStock])).toEqual([["Basmati Rice", 25], ["Paneer", undefined]]);
  });
});
