import { describe, expect, it } from "vitest";
import { computeTaxSummary } from "../tax-math";

const line = (name: string, rate: number, amount: number) => ({ name, rate, amount });

describe("computeTaxSummary (W6)", () => {
  it("groups by location, name and rate, so two rates of one tax are two rows", () => {
    const { rows, totalTax } = computeTaxSummary([
      { taxableValue: 1000, locationName: null, taxLines: [line("Sales tax", 8.875, 88.75)] },
      { taxableValue: 1000, locationName: null, taxLines: [line("Sales tax", 8.25, 82.5)] },
      { taxableValue: 0.1, locationName: null, taxLines: [line("Sales tax", 8.25, 0.01)] },
      { taxableValue: 200, locationName: "Austin", taxLines: [line("Sales tax", 8.25, 16.5)] },
    ]);
    expect(rows).toEqual([
      { location: null, name: "Sales tax", rate: 8.25, net: 1000.1, tax: 82.51, invoices: 2 },
      { location: null, name: "Sales tax", rate: 8.875, net: 1000, tax: 88.75, invoices: 1 },
      { location: "Austin", name: "Sales tax", rate: 8.25, net: 200, tax: 16.5, invoices: 1 },
    ]);
    expect(totalTax).toBe(187.76);
  });

  it("Quebec: both taxes are on the same amount; an invoice without tax adds no row", () => {
    expect(
      computeTaxSummary([
        { taxableValue: 1000, locationName: null, taxLines: [line("GST", 5, 50), line("QST", 9.975, 99.75)] },
        { taxableValue: 400, locationName: null, taxLines: [] },
      ]),
    ).toEqual({
      rows: [
        { location: null, name: "GST", rate: 5, net: 1000, tax: 50, invoices: 1 },
        { location: null, name: "QST", rate: 9.975, net: 1000, tax: 99.75, invoices: 1 },
      ],
      totalTax: 149.75,
    });
  });
});
