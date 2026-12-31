import { describe, it, expect } from "vitest";
import { onlinePaymentsIn, paymentMethodsFor, round2, round3 } from "../payment-math";

describe("round2 / round3 (the one copy, issue 74)", () => {
  it("rounds halves up, including the float cases a plain Math.round misses", () => {
    expect(round2(1.005)).toBe(1.01);
    expect(round3(1.0005)).toBe(1.001);
  });
});

describe("payment methods by country (W8)", () => {
  it("India keeps today's list in today's order; an unknown country is India", () => {
    expect(paymentMethodsFor("IN")).toEqual(["UPI", "CARD", "NET_BANKING", "CASH", "BANK_TRANSFER"]);
    expect(paymentMethodsFor(null)).toEqual(paymentMethodsFor("IN"));
  });
  it("abroad offers cash, card and bank transfer only", () => {
    for (const code of ["US", "GB", "CA", "AU"]) expect(paymentMethodsFor(code)).toEqual(["CASH", "CARD", "BANK_TRANSFER"]);
  });
  it("online payments (Razorpay, UPI, pay links) only in India", () => {
    expect(onlinePaymentsIn("IN")).toBe(true);
    expect(onlinePaymentsIn(undefined)).toBe(true);
    for (const code of ["US", "GB", "CA", "AU"]) expect(onlinePaymentsIn(code)).toBe(false);
  });
});
