import { describe, expect, it } from "vitest";
import type { PlatformBusinessBilling } from "@platterly/contract";
import { longDate } from "../format";
import { applyBilling, storeKeyFor } from "../products";
import type { SampleProduct } from "../sample-catalogue";

const product = (key: string): SampleProduct => ({ key, name: key, tagline: "", status: "NONE", plans: [] });
const sub = (over: Record<string, unknown>) => ({ id: "s1", status: "ACTIVE", plan: { id: "plan_premium", code: "premium", name: "Premium" }, billingInterval: "ANNUAL", startDate: "2026-10-30T13:43:45.000Z", trialEndsAt: null, currentPeriodEnd: "2027-10-30T13:43:45.000Z", pending: null, ...over });
const billing = (productKey: string, subscription: unknown): PlatformBusinessBilling =>
  ({ businessId: "biz_" + "a".repeat(32), generatedAt: "2026-11-07T00:00:00.000Z", products: [{ productKey, name: productKey, billing: { onlineBillingAvailable: true, subscription, history: [], payments: [] } }] }) as unknown as PlatformBusinessBilling;

describe("Store: a business's real subscriptions on the products", () => {
  it("an active paid plan is SUBSCRIBED with its plan, frequency and renewal date, and Ops's `catering` is the Store's `caterly`", () => {
    const [p] = applyBilling([product("caterly")], billing("catering", sub({})));
    expect(storeKeyFor("catering")).toBe("caterly");
    expect(p.status).toBe("SUBSCRIBED");
    expect(p.subscription).toEqual({ planId: "plan_premium", planName: "Premium", interval: "ANNUAL", nextRenewal: "2027-10-30" });
  });

  it("a trial is TRIAL with its end date", () => {
    const ends = new Date(Date.now() + 7 * 86_400_000); // always in the future, so the trial is still running whenever this is run
    const [p] = applyBilling([product("caterly")], billing("catering", sub({ status: "TRIALING", billingInterval: null, trialEndsAt: ends.toISOString(), currentPeriodEnd: null })));
    expect(p.status).toBe("TRIAL");
    expect(p.trialEndsAt).toBe(new Date(ends.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10)); // India's day, the default zone
  });

  it("a trial ends on the person's own day, not the UTC one (#190)", () => {
    const now = new Date("2027-01-02T00:00:00Z");
    const trial = billing("catering", sub({ status: "TRIALING", billingInterval: null, trialEndsAt: "2027-01-08T20:00:00.000Z", currentPeriodEnd: null }));
    const ends = (zone?: string) => longDate(applyBilling([product("caterly")], trial, now, zone)[0].trialEndsAt!);
    expect(ends()).toBe("9 Jan 2027");
    expect(ends("Asia/Kolkata")).toBe("9 Jan 2027");
    expect(ends("America/New_York")).toBe("8 Jan 2027");
  });

  it("the renewal and stopped-renewal days are India's, as the plan's own wording says", () => {
    const [p] = applyBilling([product("caterly")], billing("catering", sub({ currentPeriodEnd: "2027-01-08T20:00:00.000Z", cancelledAt: "2026-12-22T20:00:00.000Z" })), new Date("2026-12-23T00:00:00Z"), "America/New_York");
    expect(p.subscription).toMatchObject({ nextRenewal: "2027-01-09", cancelledAt: "2026-12-23" });
    expect(p.display?.detail).toContain("9 Jan 2027");
  });

  it("a locked or cancelled plan, no subscription, and a product Ops did not mention all stay not subscribed", () => {
    for (const status of ["LOCKED", "CANCELLED"]) expect(applyBilling([product("caterly")], billing("catering", sub({ status })))[0].status).toBe("NONE");
    expect(applyBilling([product("caterly")], billing("catering", null))[0].status).toBe("NONE");
    expect(applyBilling([product("rivo")], billing("catering", sub({})))[0].status).toBe("NONE");
  });

  it("a scheduled downgrade and a cancel come through, so the Manage page can show and undo them", () => {
    const [p] = applyBilling([product("caterly")], billing("catering", sub({ pending: { planId: "plan_lite", planName: "Lite", interval: "MONTHLY" }, cancelledAt: "2026-11-08T10:00:00.000Z" })));
    expect(p.subscription?.pending).toEqual({ planId: "plan_lite", planName: "Lite", interval: "MONTHLY" });
    expect(p.subscription?.cancelledAt).toBe("2026-11-08");
    expect(applyBilling([product("caterly")], billing("catering", sub({})))[0].subscription).not.toHaveProperty("pending");
  });

  it("a paid plan with no period end still shows, with an empty renewal date", () => {
    const [p] = applyBilling([product("caterly")], billing("catering", sub({ currentPeriodEnd: null })));
    expect(p.subscription?.nextRenewal).toBe("");
  });
});
