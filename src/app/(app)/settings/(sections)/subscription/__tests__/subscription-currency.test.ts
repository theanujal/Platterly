// W9 Task 6: Settings > Subscription prints a kitchen abroad's plan money in its currency, without "GST included"; India's page is unchanged.
// The page itself is rendered; only what it loads (session, Ops billing, limits, country) is stood in for.
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingView, PlanOffer } from "@platterly/contract";

const state = vi.hoisted(() => ({ country: "US", view: null as unknown, plans: [] as unknown[] }));
vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId: "org_1" }), canSee: async () => true, hasPermission: async () => true }));
vi.mock("@/lib/platform/config", () => ({ storeManageUrl: () => "https://store.example/manage/caterly" }));
vi.mock("@/modules/ops-link/entitlements", () => ({ getEntitlements: async () => ({}), limitOf: () => null }));
vi.mock("@/modules/ops-link/plan-billing", () => ({ loadPlanBilling: async () => ({ state: "ok", view: state.view, plans: state.plans }) }));
vi.mock("@/modules/payments/tax-settings", () => ({ countryOfKitchen: async () => ({ code: state.country }) }));

const rupees = (amount: number) => ({ amount, gstPercent: 18, gstAmount: amount * 0.18, total: amount * 1.18 });
const dollars = (amount: number) => ({ amount, gstPercent: 0, gstAmount: 0, total: amount, currency: "USD" as const });
const plan = { id: "p1", code: "premium", name: "Premium", description: null, highlights: ["Everything"], monthly: rupees(1000), annual: rupees(10000), prices: [{ currency: "USD", monthly: dollars(29), annual: dollars(290) }] } as PlanOffer;
const view = (currency?: "USD"): BillingView => ({
  onlineBillingAvailable: true,
  subscription: { id: "s1", status: "ACTIVE", plan: { id: "p1", code: "premium", name: "Premium" }, billingInterval: "ANNUAL", startDate: "2027-01-02T00:00:00.000Z", trialEndsAt: null, currentPeriodEnd: "2028-01-02T00:00:00.000Z", pending: null },
  history: [{ id: "h1", planName: "Premium", status: "ACTIVE", startDate: "2027-01-02T00:00:00.000Z", endDate: null }],
  payments: [{ id: "pay1", planName: "Premium", interval: "ANNUAL", total: currency ? 290 : 11800, paidAt: "2027-01-02T00:00:00.000Z", periodStart: null, periodEnd: null, invoiceNumber: "FP-1", ...(currency ? { currency } : {}) }],
}) as unknown as BillingView;

async function render() {
  const { default: SubscriptionPage } = await import("../page");
  return renderToStaticMarkup(await SubscriptionPage());
}

describe("Settings > Subscription money", () => {
  beforeEach(() => { state.plans = [plan]; });

  it("a US kitchen paying in dollars: dollars everywhere, no rupees, no GST wording", async () => {
    state.country = "US";
    state.view = view("USD");
    const html = await render();
    for (const want of ["$29", "$290"]) expect(html).toContain(want);
    expect(html).not.toMatch(/₹|GST/);
  });

  it("an India kitchen: rupees and the GST line, as before", async () => {
    state.country = "IN";
    state.view = view();
    const html = await render();
    for (const want of ["₹1,180", "₹11,800", "What you have paid for your plan, GST included"]) expect(html).toContain(want);
    expect(html).not.toContain("$");
  });
});
