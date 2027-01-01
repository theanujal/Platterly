// W9 Task 6: the Store shows each business its own currency. India's products, prices and wording are untouched.
import { describe, expect, it } from "vitest";
import type { BillingView, PlanOffer } from "@platterly/contract";
import { inCurrency, inr, offerFor, price, storeCurrency } from "../format";
import type { SampleProduct } from "../sample-catalogue";

const rupees = (amount: number) => ({ amount, gstPercent: 18, gstAmount: Math.round(amount * 18) / 100, total: Math.round(amount * 118) / 100 });
const abroad = (currency: "USD" | "GBP", amount: number) => ({ amount, gstPercent: 0, gstAmount: 0, total: amount, currency });
const basic = { id: "p1", code: "basic", name: "Basic", description: null, highlights: [], monthly: rupees(999), annual: rupees(9990), prices: [{ currency: "USD", monthly: abroad("USD", 29), annual: abroad("USD", 290) }, { currency: "GBP", monthly: abroad("GBP", 24), annual: null }] } as PlanOffer;
const local = { id: "p2", code: "local", name: "Local", description: null, highlights: [], monthly: rupees(500), annual: null } as PlanOffer;
const product: SampleProduct = { key: "caterly", name: "Caterly", tagline: "Plans from ₹589.99 a month, GST included.", status: "NONE", plans: [basic, local] };

describe("offerFor", () => {
  it("India: the plan's own prices; abroad: that currency's row, or nothing", () => {
    expect(offerFor(basic, "INR")).toStrictEqual({ monthly: basic.monthly, annual: basic.annual });
    expect(offerFor(basic, "USD")).toStrictEqual({ monthly: abroad("USD", 29), annual: abroad("USD", 290) });
    expect(offerFor(basic, "GBP")!.annual).toBeNull();
    expect(offerFor(basic, "CAD")).toBeNull();
    expect(offerFor(local, "USD")).toBeNull();
  });
});

describe("price", () => {
  it("rupees exactly as inr(); abroad in the currency, whole when whole", () => {
    for (const n of [999, 1178.82, 0]) expect(price(n)).toBe(inr(n));
    expect([price(29, "USD"), price(29.5, "GBP"), price(395, "CAD"), price(450, "AUD")]).toStrictEqual(["$29", "£29.50", "$395", "$450"]);
  });
});

describe("inCurrency", () => {
  it("India: the same products, untouched", () => {
    const list = [product];
    expect(inCurrency(list, "INR")).toBe(list);
  });
  it("abroad: only plans priced there, in that currency, with no GST in the tagline", () => {
    const [us] = inCurrency([product], "USD");
    expect(us.plans.map((p) => [p.name, p.monthly.total, p.annual?.total ?? null])).toStrictEqual([["Basic", 29, 290]]);
    expect(us.tagline).toBe("Plans from $29 a month.");
    expect(us.currency).toBe("USD");
  });
  it("abroad with no price at all: no plans and the not-on-sale line", () => {
    const [ca] = inCurrency([product], "CAD");
    expect(ca.plans).toStrictEqual([]);
    expect(ca.tagline).toBe("Plans are not on sale in your country yet. Please contact Platterly.");
  });
});

describe("storeCurrency", () => {
  const view = (over: Partial<BillingView>): BillingView => ({ onlineBillingAvailable: true, subscription: null, payments: [], ...over }) as BillingView;
  const running = { id: "s", status: "ACTIVE", plan: { id: "p1", code: "basic", name: "Basic" }, billingInterval: "ANNUAL", startDate: "", trialEndsAt: null, currentPeriodEnd: null, pending: null } as BillingView["subscription"];
  it("the business's country decides, India for anything else", () => {
    expect([storeCurrency("US"), storeCurrency("GB"), storeCurrency("IN"), storeCurrency(null), storeCurrency("FR")]).toStrictEqual(["USD", "GBP", "INR", "INR", "INR"]);
  });
  it("a running paid subscription keeps its own currency, as in Ops", () => {
    const paidUsd = view({ subscription: running, payments: [{ currency: "USD" } as BillingView["payments"][number]] });
    expect(storeCurrency("GB", paidUsd)).toBe("USD");
    expect(storeCurrency("GB", view({ subscription: { ...running!, status: "TRIALING", billingInterval: null }, payments: [] }))).toBe("GBP");
  });
});
