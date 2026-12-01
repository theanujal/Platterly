import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Finance, view only (mobile plan, Phase 3 step 5): Profitability and Expenses as the web pages show them. Real auth (bearer sessions), roles and data.
// Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { listProfitability } from "@/modules/expenses/expense";
import { defaultGrants, saveRoleGrants } from "@/modules/roles/role-grants";
import { GET as profitabilityRoute } from "../finance/profitability/route";
import { GET as expensesRoute } from "../finance/expenses/route";
import { GET as meRoute } from "../me/route";
import { GET as orderExpensesRoute } from "../orders/[id]/expenses/route";
import { computeProfitability } from "@/modules/expenses/profitability";
import { orderStockCostTotals } from "@/modules/inventory/batches";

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

const DAY = 86_400_000;
const utcToday = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");

/** This month: T-1 (₹10,000, ₹2,000 food expense). Last month: L-1 (₹4,000). A cancelled C-1. A ₹500 company expense and a monthly rent template due since last month. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Finance", slug: `mobf-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobf-test-${crypto.randomUUID()}`, name: "Mobile Finance" } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000778" } });
  const today = utcToday();
  const lastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1) - DAY);
  const order = (orderNumber: string, day: Date, total: number, status = "APPROVED") =>
    prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, orderNumber, eventStartDate: day, eventEndDate: day, total, balance: total, status: status as never, totalParticipants: 50, venue: "Sri Hall" } });
  const thisOne = await order("T-1", today, 10000);
  await order("L-1", lastMonth, 4000);
  await order("C-1", today, 9000, "CANCELLED");
  await prisma.expense.create({ data: { organizationId: org.id, orderId: thisOne.id, category: "FOOD", amount: 2000, spentAt: today } });
  await prisma.expense.create({ data: { organizationId: org.id, category: "UTILITIES", amount: 500, spentAt: today, supplierName: "KSEB", notes: "Power" } });
  await prisma.recurringExpense.create({ data: { organizationId: org.id, category: "RENT", amount: 1500, frequency: "MONTHLY", startDate: lastMonth } });
  return { org, thisOne };
}

async function person(organizationId: string, role: string) {
  const user = await prisma.user.create({ data: { id: `mobf-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobf-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, id = "") => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return route(new Request(`http://catering.localhost/api/mobile/v1/${path}`, { headers: current.headers }), { params: Promise.resolve({ id }) });
};

describe("GET /api/mobile/v1/finance/profitability", () => {
  it("owner: the web's rows and totals, cancelled orders left out", async () => {
    const { org } = await kitchen();
    const res = await call(profitabilityRoute, await person(org.id, "owner"), "finance/profitability");
    expect(res.status).toBe(200);
    const body = await res.json();
    const rows = await listProfitability(org.id, {});
    expect(body.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(["T-1", "L-1"]);
    expect(body.totals).toEqual({ revenue: 14000, cost: rows.reduce((s, r) => s + r.totalCost, 0), profit: 14000 - rows.reduce((s, r) => s + r.totalCost, 0), marginPercent: expect.any(Number) });
    expect(body.orders[0]).toMatchObject({ orderNumber: "T-1", customerName: "Asha Rao", revenue: 10000, totalCost: 2000, profit: 8000, venue: "Sri Hall", eventDate: utcToday().toISOString().slice(0, 10) });
    expect(body.range).toEqual({ preset: "all", from: null, to: null });
  });

  it("accounts (no profitability key) and the kitchen role are refused", async () => {
    const { org } = await kitchen();
    expect((await call(profitabilityRoute, await person(org.id, "accounts"), "finance/profitability")).status).toBe(403);
    expect((await call(profitabilityRoute, await person(org.id, "kitchen"), "finance/profitability")).status).toBe(403);
  });

  it("follows the range: this month, a reversed custom range, junk falls back to all", async () => {
    const { org } = await kitchen();
    const token = await person(org.id, "owner");
    const month = await (await call(profitabilityRoute, token, "finance/profitability?range=this-month")).json();
    expect(month.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(["T-1"]);
    expect(month.range.preset).toBe("this-month");
    const reversed = await (await call(profitabilityRoute, token, "finance/profitability?from=2030-12-31&to=2020-01-01")).json();
    expect(reversed.range).toEqual({ preset: "custom", from: "2020-01-01", to: "2030-12-31" });
    const junk = await (await call(profitabilityRoute, token, "finance/profitability?from=junk")).json();
    expect(junk.range.preset).toBe("all");
    expect(junk.orders).toHaveLength(2);
  });

  it("can.openOrders follows the app's order page: owner yes, a kitchen role given only expenses and profitability no", async () => {
    const { org } = await kitchen();
    expect((await (await call(profitabilityRoute, await person(org.id, "owner"), "finance/profitability")).json()).can).toEqual({ openOrders: true });
    await saveRoleGrants(org.id, "kitchen", { ...defaultGrants("kitchen"), expenses: ["view"], sensitive: ["profitability"] });
    const res = await call(profitabilityRoute, await person(org.id, "kitchen"), "finance/profitability");
    expect(res.status).toBe(200);
    expect((await res.json()).can).toEqual({ openOrders: false });
  });
});

describe("GET /api/mobile/v1/finance/expenses", () => {
  it("owner: every expense, totals by kind, no attachments or supplier ids", async () => {
    const { org, thisOne } = await kitchen();
    const res = await call(expensesRoute, await person(org.id, "owner"), "finance/expenses");
    expect(res.status).toBe(200);
    const body = await res.json();
    const rent = body.expenses.filter((e: { category: string }) => e.category === "RENT");
    expect(rent.length).toBeGreaterThan(0);
    expect(rent[0]).toMatchObject({ categoryLabel: expect.any(String), recurring: true, orderId: null });
    const food = body.expenses.find((e: { category: string }) => e.category === "FOOD");
    expect(food).toMatchObject({ orderId: thisOne.id, orderNumber: "T-1", customerName: "Asha Rao", amount: 2000, recurring: false });
    for (const e of body.expenses) {
      expect(e).not.toHaveProperty("attachments");
      expect(e).not.toHaveProperty("supplierId");
    }
    expect(body.totals.order).toBe(2000);
    expect(body.totals.order + body.totals.company).toBe(body.totals.all);
  });

  it("books a due recurring expense once, even when two calls run together", async () => {
    const { org } = await kitchen();
    const token = await person(org.id, "owner");
    await Promise.all([call(expensesRoute, token, "finance/expenses"), call(expensesRoute, token, "finance/expenses")]);
    const booked = await prisma.expense.groupBy({ by: ["spentAt"], where: { organizationId: org.id, category: "RENT" }, _count: true });
    expect(booked.length).toBeGreaterThan(0);
    for (const b of booked) expect(b._count).toBe(1);
  });

  it("accounts may view; the kitchen role is refused", async () => {
    const { org } = await kitchen();
    expect((await call(expensesRoute, await person(org.id, "accounts"), "finance/expenses")).status).toBe(200);
    expect((await call(expensesRoute, await person(org.id, "kitchen"), "finance/expenses")).status).toBe(403);
  });
});

describe("GET /api/mobile/v1/me finance flags", () => {
  it("can.finance follows expenses:view, can.reports follows reports:view", async () => {
    const { org } = await kitchen();
    const can = async (role: string) => (await (await call(meRoute, await person(org.id, role), "me")).json()).can;
    expect(await can("owner")).toMatchObject({ finance: true, reports: true });
    expect(await can("accounts")).toMatchObject({ finance: true, reports: true });
    expect(await can("kitchen")).toMatchObject({ finance: false, reports: false });
  });
});

describe("GET /api/mobile/v1/orders/[id]/expenses", () => {
  const path = (id: string) => `orders/${id}/expenses`;

  it("owner: the web order page's profit and the order's expenses", async () => {
    const { org, thisOne } = await kitchen();
    const res = await call(orderExpensesRoute, await person(org.id, "owner"), path(thisOne.id), thisOne.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    const stock = (await orderStockCostTotals([thisOne.id])).get(thisOne.id)?.cost ?? 0;
    expect(body.profitability).toEqual(computeProfitability(10000, [{ category: "FOOD", amount: 2000 }], stock));
    expect(body.expenses).toEqual([{ id: expect.any(String), category: "FOOD", categoryLabel: expect.any(String), amount: 2000, spentAt: utcToday().toISOString().slice(0, 10), paymentMethod: null, supplierName: null, notes: null }]);
  });

  it("refuses roles whose web order page has no Expenses card (approval-only), and the kitchen role", async () => {
    const { org, thisOne } = await kitchen();
    for (const role of ["accounts", "staff", "kitchen"]) expect((await call(orderExpensesRoute, await person(org.id, role), path(thisOne.id), thisOne.id)).status).toBe(403);
  });

  it("another business's order is not found", async () => {
    const { org } = await kitchen();
    const other = await kitchen();
    expect((await call(orderExpensesRoute, await person(org.id, "owner"), path(other.thisOne.id), other.thisOne.id)).status).toBe(404);
  });

  it("without the profitability key the expenses come, the profit does not", async () => {
    const { org, thisOne } = await kitchen();
    await saveRoleGrants(org.id, "salesEvents", { ...defaultGrants("salesEvents"), expenses: ["view"] });
    const res = await call(orderExpensesRoute, await person(org.id, "salesEvents"), path(thisOne.id), thisOne.id);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.profitability).toBeNull();
    expect(body.expenses).toHaveLength(1);
  });
});
