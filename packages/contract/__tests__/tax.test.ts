import { describe, expect, it } from "vitest";
import { parseTaxLines, taxLabel, taxLineError, taxNamesFor, taxOn, type TaxLine } from "@platterly/contract/tax";

// W6 Task 1. The rules and their sources are in packages/contract/src/tax.ts.
const SALES_TAX: TaxLine = { name: "Sales tax", rate: 8.25 };
const QUEBEC: TaxLine[] = [{ name: "GST", rate: 5 }, { name: "QST", rate: 9.975 }];

describe("taxOn", () => {
  const cases: [string, number, TaxLine[], { net: number; amounts: number[]; gross: number }][] = [
    ["Texas", 1000, [SALES_TAX], { net: 1000, amounts: [82.5], gross: 1082.5 }],
    ["Quebec, both on the same amount", 1000, QUEBEC, { net: 1000, amounts: [50, 99.75], gross: 1149.75 }],
    ["Ontario", 19.99, [{ name: "HST", rate: 13 }], { net: 19.99, amounts: [2.6], gross: 22.59 }],
    ["UK", 1000, [{ name: "VAT", rate: 20 }], { net: 1000, amounts: [200], gross: 1200 }],
    ["Australia", 100, [{ name: "GST", rate: 10 }], { net: 100, amounts: [10], gross: 110 }],
    ["India, inside the state", 100000, [{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 2.5 }], { net: 100000, amounts: [2500, 2500], gross: 105000 }],
    ["India, across states", 100000, [{ name: "IGST", rate: 5 }], { net: 100000, amounts: [5000], gross: 105000 }],
    ["no lines", 500, [], { net: 500, amounts: [], gross: 500 }],
    ["zero", 0, [SALES_TAX], { net: 0, amounts: [0], gross: 0 }],
    ["a discount larger than the order", -50, [SALES_TAX], { net: -50, amounts: [0], gross: -50 }],
    // Texas Comptroller's own example: 20.625 rounds up to 20.63.
    ["half a cent rounds up", 250, [SALES_TAX], { net: 250, amounts: [20.63], gross: 270.63 }],
    // 18.5 x 15% is 2.775, which a plain float keeps as 2.77499…
    ["half a cent a float would lose", 18.5, [{ name: "VAT", rate: 15 }], { net: 18.5, amounts: [2.78], gross: 21.28 }],
  ];
  it.each(cases)("%s", (_name, amount, lines, expected) => {
    const result = taxOn(amount, lines);
    expect(result.net).toBe(expected.net);
    expect(result.lines.map((l) => l.amount)).toEqual(expected.amounts);
    expect(result.gross).toBe(expected.gross);
  });

  it("the parts always add up to the total, for every cent from 0.01 to 50.00", () => {
    for (let cents = 1; cents <= 5000; cents++) {
      const r = taxOn(cents / 100, QUEBEC);
      expect(Math.round(r.net * 100)).toBe(cents);
      expect(cents + r.lines.reduce((sum, l) => sum + Math.round(l.amount * 100), 0)).toBe(Math.round(r.gross * 100));
      expect(cents + Math.round(r.tax * 100)).toBe(Math.round(r.gross * 100));
    }
  });

  it("an order without tax keeps its total to the last float bit", () => {
    const total = 0.1 + 0.2;
    expect(taxOn(total, [])).toEqual({ net: total, tax: 0, gross: total, lines: [] });
  });

  it("keeps the line's own registration number", () => {
    expect(taxOn(100, [{ name: "QST", rate: 9.975, number: "1234567890TQ0001" }]).lines[0].number).toBe("1234567890TQ0001");
  });
});

describe("taxLineError", () => {
  it.each([0, 9.975, 30])("accepts a rate of %s", (rate) => {
    expect(taxLineError([{ name: "GST", rate }], "CA")).toBeNull();
  });
  it.each([-1, 30.001, Number.NaN, Number.POSITIVE_INFINITY, 8.2505])("refuses a rate of %s", (rate) => {
    expect(taxLineError([{ name: "Sales tax", rate }], "US")).toBe("A tax rate must be from 0 to 30, with up to 3 decimals.");
  });
  it("refuses a name the country does not use, and the same name twice", () => {
    expect(taxLineError([{ name: "", rate: 5 }], "US")).toBe("Choose a tax name from the list.");
    expect(taxLineError([{ name: "VAT", rate: 5 }], "US")).toBe("Choose a tax name from the list.");
    expect(taxLineError([{ name: "GST", rate: 5 }, { name: "GST", rate: 7 }], "CA")).toBe("Each tax can be added only once.");
  });
  it("allows two lines in Canada and one elsewhere", () => {
    expect(taxLineError(QUEBEC, "CA")).toBeNull();
    expect(taxLineError([...QUEBEC, { name: "PST", rate: 7 }], "CA")).toBe("You can add up to 2 taxes.");
    expect(taxLineError([SALES_TAX, SALES_TAX], "US")).toBe("You can add only one tax.");
    expect(taxLineError([], "GB")).toBeNull();
  });
  it("refuses a registration number over 30 characters", () => {
    expect(taxLineError([{ name: "QST", rate: 9.975, number: "1".repeat(31) }], "CA")).toBe("A registration number can have up to 30 characters.");
  });
});

describe("taxNamesFor", () => {
  it("Canada follows the province, by code or name", () => {
    const offered = ["GST", "HST", "PST", "QST", "RST"];
    expect(taxNamesFor("CA", "Quebec")).toEqual({ offered, preset: ["GST", "QST"] });
    expect(taxNamesFor("CA", " qc ")).toEqual({ offered, preset: ["GST", "QST"] });
    expect(taxNamesFor("CA", "Ontario")).toEqual({ offered, preset: ["HST"] });
    expect(taxNamesFor("CA", null)).toEqual({ offered, preset: [] });
    expect(taxNamesFor("CA", "Texas")).toEqual({ offered, preset: [] });
  });
  it("the others have one name", () => {
    expect(taxNamesFor("US")).toEqual({ offered: ["Sales tax"], preset: ["Sales tax"] });
    expect(taxNamesFor("GB")).toEqual({ offered: ["VAT"], preset: ["VAT"] });
    expect(taxNamesFor("AU", "Victoria")).toEqual({ offered: ["GST"], preset: ["GST"] });
  });
});

describe("parseTaxLines", () => {
  it("reads stored lines and drops anything malformed", () => {
    expect(parseTaxLines([{ name: "QST", rate: 9.975, amount: 99.75, number: "TQ1" }, { name: "GST", rate: 5 }])).toEqual([
      { name: "QST", rate: 9.975, amount: 99.75, number: "TQ1" },
      { name: "GST", rate: 5, amount: 0 },
    ]);
    for (const bad of ["x", null, undefined, {}, [{ name: 1 }], [{ name: "GST", rate: "5" }], [null]]) expect(parseTaxLines(bad)).toEqual([]);
  });
});

it("taxLabel names the tax and its rate", () => {
  expect(taxLabel({ name: "QST", rate: 9.975 })).toBe("QST 9.975%");
  expect(taxLabel({ name: "VAT", rate: 20 })).toBe("VAT 20%");
});
