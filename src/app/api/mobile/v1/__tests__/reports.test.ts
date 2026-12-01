import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Reports, view only (mobile plan, Phase 3 step 5): the web Reports page's tabs, checks and loaders. Real auth (bearer sessions), roles, locations and data.
// Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { resolveRange } from "@/modules/expenses/date-range";
import { loadEventsReport, loadSalesReport } from "@/modules/reports/reports";
import { loadFinanceReport, loadInventoryReport, loadMenuReport, loadStorefrontReport } from "@/modules/reports/more-reports";
import { GET as tabsRoute } from "../reports/route";
import { GET as tabRoute } from "../reports/[tab]/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/** Locations on. North: N-1 ₹6,000 with a ₹1,000 food expense; South: S-1 ₹3,000. A ₹700 company expense. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Reports", slug: `mobr-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobr-test-${crypto.randomUUID()}`, name: "Mobile Reports Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000779" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const day = new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");
  const at = async (orderNumber: string, locationId: string, total: number) => {
    const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: day, eventEndDate: day, total, balance: total, status: "APPROVED", totalParticipants: 40 } });
    await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: orderNumber, startDate: day, endDate: day, assignedKitchenId: locationId, guestCount: 40 } });
    return order;
  };
  const n1 = await at("N-1", north!.id, 6000);
  await at("S-1", south!.id, 3000);
  await prisma.expense.create({ data: { organizationId: org.id, orderId: n1.id, category: "FOOD", amount: 1000, spentAt: day } });
  await prisma.expense.create({ data: { organizationId: org.id, category: "RENT", amount: 700, spentAt: day } });
  return { org, north: north!, south: south! };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobr-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobr-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

type Route = (request: Request, context: { params: Promise<{ tab: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, tab = "") => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return route(new Request(`http://catering.localhost/api/mobile/v1/${path}`, { headers: current.headers }), { params: Promise.resolve({ tab }) });
};
const tabs = async (token: string) => (await (await call(tabsRoute, token, "reports")).json()).tabs;
/** What the web page renders, through the same JSON the route sends (dates as ISO strings). */
const asJson = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("GET /api/mobile/v1/reports", () => {
  it("lists the tabs the web page would show each role", async () => {
    const { org } = await kitchen();
    expect(await tabs(await person(org.id, "owner"))).toEqual(["sales", "events", "menu", "inventory", "finance", "storefront"]);
    // Accounts: financialReports and expenses:view, no inventory → no Inventory tab.
    expect(await tabs(await person(org.id, "accounts"))).toEqual(["sales", "events", "menu", "finance", "storefront"]);
    expect((await call(tabsRoute, await person(org.id, "kitchen"), "reports")).status).toBe(403);
  });
});

describe("GET /api/mobile/v1/reports/[tab]", () => {
  it("refuses a tab the role may not open, and an unknown tab", async () => {
    const { org } = await kitchen();
    const accounts = await person(org.id, "accounts");
    expect((await call(tabRoute, accounts, "reports/inventory", "inventory")).status).toBe(403);
    expect((await call(tabRoute, accounts, "reports/nonsense", "nonsense")).status).toBe(403);
  });

  it.each(["all", "this-month"])("each tab's data equals the web loader's for ?range=%s (owner)", async (preset) => {
    const { org } = await kitchen();
    const token = await person(org.id, "owner");
    const range = resolveRange({ range: preset });
    const scope = { organizationId: org.id, locationId: null };
    const web: Record<string, unknown> = {
      sales: await loadSalesReport(scope, range),
      events: await loadEventsReport(scope, range),
      menu: await loadMenuReport(scope, range),
      inventory: await loadInventoryReport(scope, range),
      finance: await loadFinanceReport(scope, range),
      storefront: await loadStorefrontReport(scope, range, { recent: true }),
    };
    for (const tab of Object.keys(web)) {
      const res = await call(tabRoute, token, `reports/${tab}?range=${preset}`, tab);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.tab).toBe(tab);
      expect(body.range.preset).toBe(preset);
      expect(body.data).toEqual(asJson(web[tab]));
    }
  });

  it("a member held to North sees North only, with the location named", async () => {
    const { org, north } = await kitchen();
    const token = await person(org.id, "accounts", north.id);
    expect((await (await call(tabsRoute, token, "reports")).json()).location).toBe("North");
    const body = await (await call(tabRoute, token, "reports/finance", "finance")).json();
    expect(body.location).toBe("North");
    // North's order only; the company expense belongs to no location, so it is left out (as the web page says).
    expect([body.data.finance.revenue, body.data.finance.expenses]).toEqual([6000, 1000]);
    expect(body.data).toEqual(asJson(await loadFinanceReport({ organizationId: org.id, locationId: north.id }, resolveRange({}))));
  });

  it("storefront's recent visitors only for roles that see the business profile", async () => {
    const { org } = await kitchen();
    const owner = await (await call(tabRoute, await person(org.id, "owner"), "reports/storefront", "storefront")).json();
    const accounts = await (await call(tabRoute, await person(org.id, "accounts"), "reports/storefront", "storefront")).json();
    expect(owner.data.recent).not.toBeNull();
    expect(accounts.data.recent).toBeNull();
  });
});
