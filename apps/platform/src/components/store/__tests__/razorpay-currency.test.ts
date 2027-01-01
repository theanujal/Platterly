// W9 Task 6: the Razorpay window opens in the order's currency from Ops; with none (India) it stays INR, as before.
import { afterEach, describe, expect, it } from "vitest";
import { openRazorpay, openRazorpaySubscription } from "../razorpay";

let seen: Record<string, unknown> | null = null;
class FakeRazorpay {
  constructor(options: Record<string, unknown>) { seen = options; }
  on() {}
  open() { (seen!.modal as { ondismiss: () => void }).ondismiss(); }
}
const g = globalThis as unknown as { window?: unknown };
afterEach(() => { delete g.window; seen = null; });

describe("Razorpay window currency", () => {
  it("a dollar order and a dollar auto-pay open in USD", async () => {
    g.window = { Razorpay: FakeRazorpay };
    await openRazorpay({ keyId: "k", razorpayOrderId: "order_1", amountPaise: 29000, businessName: "B", description: "d", currency: "USD" }, { name: "Sam" });
    expect([seen!.currency, seen!.amount]).toStrictEqual(["USD", 29000]);
    await openRazorpaySubscription({ keyId: "k", razorpaySubscriptionId: "sub_1", amountPaise: 2900, businessName: "B", description: "d", currency: "USD" }, { name: "Sam" });
    expect(seen!.currency).toBe("USD");
  });
  it("India: no currency from Ops means INR, as before", async () => {
    g.window = { Razorpay: FakeRazorpay };
    await openRazorpay({ keyId: "k", razorpayOrderId: "order_2", amountPaise: 117882, businessName: "B", description: "d" }, { name: "Sam" });
    expect(seen!.currency).toBe("INR");
    await openRazorpaySubscription({ keyId: "k", razorpaySubscriptionId: "sub_2", amountPaise: 117882, businessName: "B", description: "d" }, { name: "Sam" });
    expect(seen!.currency).toBe("INR");
  });
});
