import { describe, expect, it } from "vitest";
import { inrTotalFor } from "../math";
import { refundInr } from "../refund-math";

const rzp = (extra: { currency?: string; base_amount?: unknown } = {}) => ({ id: "pay_x", status: "captured", amount: 2900, method: "card", ...extra });

describe("W10: the rupee value of a payment", () => {
  it("a rupee payment is worth its own total", () => {
    expect(inrTotalFor(rzp(), "INR", 1178.82)).toBe(1178.82);
  });

  it("a foreign payment is worth what Razorpay settled, in rupees", () => {
    expect(inrTotalFor(rzp({ currency: "USD", base_amount: 243600 }), "USD", 29)).toBe(2436);
    expect(inrTotalFor(rzp({ currency: "GBP", base_amount: 254399 }), "GBP", 24)).toBe(2543.99);
  });

  it("no usable base_amount means no rupee value yet", () => {
    for (const base of [undefined, null, 0, -5, 12.5, "243600"]) expect(inrTotalFor(rzp({ currency: "USD", base_amount: base }), "USD", 29)).toBeNull();
  });
});

describe("W10: the rupee value of a refund, at the payment's own rate", () => {
  const usd = { total: 29, inrTotal: 2436 };
  it("takes the same share of the rupee value as of the payment", () => {
    expect(refundInr(14.5, usd)).toBe(1218);
    expect(refundInr(10, usd)).toBe(840);
    expect(refundInr(29, usd)).toBe(2436);
  });

  it("rounds to the paisa, half up", () => {
    expect(refundInr(1, { total: 2, inrTotal: 0.01 })).toBe(0.01); // 0.005
    expect(refundInr(1, { total: 3, inrTotal: 0.05 })).toBe(0.02); // 0.01666…
    expect(refundInr(1, { total: 3, inrTotal: 0.04 })).toBe(0.01); // 0.01333…
  });

  it("has none while the payment has none", () => {
    expect(refundInr(14.5, { total: 29, inrTotal: null })).toBeNull();
  });
});
