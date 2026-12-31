import { onlinePaymentsIn, paymentMethodsFor } from "../payment-methods";

/** W8, the app's copy of src/modules/payments/payment-math.ts: India as before, abroad no UPI, net banking or pay links. */
describe("payment methods by country", () => {
  it("India, a missing or an unknown country keep today's list in today's order", () => {
    for (const code of ["IN", undefined, "ZZ"]) expect(paymentMethodsFor(code)).toEqual(["UPI", "CASH", "CARD", "NET_BANKING", "BANK_TRANSFER"]);
  });
  it("abroad offers cash, card and bank transfer", () => {
    for (const code of ["US", "GB", "CA", "AU"]) expect(paymentMethodsFor(code)).toEqual(["CASH", "CARD", "BANK_TRANSFER"]);
  });
  it("pay links only in India", () => {
    expect(onlinePaymentsIn("IN")).toBe(true);
    expect(onlinePaymentsIn(undefined)).toBe(true);
    for (const code of ["US", "GB", "CA", "AU"]) expect(onlinePaymentsIn(code)).toBe(false);
  });
});
