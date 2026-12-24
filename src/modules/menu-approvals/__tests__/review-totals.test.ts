import { describe, expect, it } from "vitest";
import { reviewTotals, type ReviewChargeInputs } from "../review-totals";

const base: ReviewChargeInputs = {
  childrenCharge: 1650,
  discount: 500,
  discountMode: "FIXED",
  discountRate: 0,
  otherCharges: 49990,
  otherChargesMode: "FIXED",
  otherChargesRate: 0,
  transportationCost: 10000,
  transportationMode: "FIXED",
  transportationRate: 0,
  customChargeLines: [{ label: "Generator", amount: 5000 }],
};

describe("reviewTotals", () => {
  it("adds fixed charges and takes off the discount, as the order does", () => {
    // 16,500 meals + 1,650 children = 18,150 subtotal; ORD-0021's own total is 82,640.
    expect(reviewTotals(16500, base)).toMatchObject({ chargesAndDiscount: 64490, total: 82640 });
  });

  it("returns each resolved line, so the saved order, the quotation and both forms share the one formula (#161)", () => {
    const pct: ReviewChargeInputs = {
      ...base,
      discountMode: "PERCENTAGE",
      discountRate: 10,
      customChargeLines: [{ label: "Service", amount: 0, mode: "PERCENTAGE", rate: 2 }],
    };
    expect(reviewTotals(10000, pct)).toEqual({
      subtotal: 11650,
      discount: 1165,
      otherCharges: 49990,
      transportationCost: 10000,
      customCharges: [{ label: "Service", amount: 233, mode: "PERCENTAGE", rate: 2 }],
      chargesAndDiscount: 59058,
      total: 70708,
      taxLines: [],
      taxTotal: 0,
    });
  });

  it("resolves percentage lines against the draft's subtotal, so they follow the meals", () => {
    const pct: ReviewChargeInputs = {
      ...base,
      discountMode: "PERCENTAGE",
      discountRate: 10,
      otherChargesMode: "PERCENTAGE",
      otherChargesRate: 5,
      transportationMode: "FIXED",
      transportationCost: 1000,
      customChargeLines: [{ label: "Service", amount: 0, mode: "PERCENTAGE", rate: 2 }],
    };
    // subtotal 10,000 + 1,650 = 11,650: discount 1,165, extra 582.5, service 233, transport 1,000.
    expect(reviewTotals(10000, pct)).toMatchObject({ chargesAndDiscount: 650.5, total: 12300.5 });
    // more meals, bigger percentages
    expect(reviewTotals(20000, pct).total).toBeGreaterThan(reviewTotals(10000, pct).total);
  });

  it("adds the tax on what is left after the discount and the charges, and leaves the total alone without tax", () => {
    expect(reviewTotals(16500, { ...base, tax: [{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 2.5 }] })).toMatchObject({
      taxLines: [{ name: "CGST", rate: 2.5, amount: 2066 }, { name: "SGST", rate: 2.5, amount: 2066 }],
      taxTotal: 4132,
      total: 86772,
    });
    expect(reviewTotals(0.1, { ...base, childrenCharge: 0.2, discount: 0, otherCharges: 0, transportationCost: 0, customChargeLines: [], tax: [] }).total).toBe(0.1 + 0.2);
  });
});
