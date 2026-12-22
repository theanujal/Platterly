import { describe, it, expect } from "vitest";
import { paymentDay, paymentTime } from "../payment-status-card";

describe("the customer's payment card dates (W3)", () => {
  const at = "2026-11-30T19:30:00.000Z"; // 01:00 on 1 Dec in India, 14:30 on 30 Nov in New York

  it("prints a payment in its kitchen's zone, not the visitor's or the server's", () => {
    expect(paymentDay(at, "Asia/Kolkata")).toBe("1 Dec 2026");
    expect(paymentTime(at, "Asia/Kolkata")).toBe("1:00 am");
    expect(paymentDay(at, "America/New_York")).toBe("30 Nov 2026");
    expect(paymentTime(at, "America/New_York")).toBe("2:30 pm");
  });

  it("keeps a picked day as that day", () => {
    expect(paymentDay("2026-12-01T00:00:00.000Z", "America/New_York")).toBe("1 Dec 2026");
  });
});
