import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions), real roles, orders and notifications. Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { GET as dashboard } from "../dashboard/route";
import { GET as notifications } from "../notifications/route";
import { POST as readNotifications } from "../notifications/read/route";

const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

/** A kitchen with one order today (₹5,000, ₹1,000 paid), and a bearer token for each role asked for. */
async function kitchenWith(...roles: string[]) {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Dash Kitchen", slug: `mobd-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}` } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const today = todayStartInZone(new Date(), await getTenantTimeZone(org.id));
  const order = await prisma.order.create({
    data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber: "MD-0001", eventStartDate: today, eventEndDate: today, total: 5000, advance: 1000, balance: 4000, status: "APPROVED", paymentStatus: "PARTIALLY_PAID", adultCount: 120 },
  });
  const context = await auth.$context;
  const tokens: Record<string, { token: string; userId: string }> = {};
  for (const role of roles) {
    const user = await prisma.user.create({ data: { id: `mobd-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobd-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(user.id);
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role, createdAt: new Date() } });
    const session = await context.internalAdapter.createSession(user.id, false, { activeOrganizationId: org.id, userAgent: "caterly-mobile" });
    tokens[role] = { token: session.token, userId: user.id };
  }
  return { org, order, tokens };
}

const call = async (route: (r: Request, c: undefined) => Promise<Response>, path: string, token: string, init: RequestInit = {}) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...(init.body ? { "content-type": "application/json" } : {}) });
  return route(new Request(`http://catering.localhost/api/mobile/v1/${path}`, { ...init, headers: current.headers }), undefined);
};

describe("GET /api/mobile/v1/dashboard", () => {
  it("the owner sees the order counts, today's orders with their money, the kitchen workload, inventory and what is owed", async () => {
    const { order, tokens } = await kitchenWith("owner");
    const res = await call(dashboard, "dashboard", tokens.owner!.token);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.orders).toMatchObject({ active: 1, needsReview: 0, awaitingApproval: 0, upcomingEvents: 0 });
    expect(body.today).toEqual({ count: 1, rows: [{ id: order.id, orderNumber: "MD-0001", customerName: "Asha Rao", eventTypeName: "Wedding", eventStartDate: order.eventStartDate.toISOString(), guests: 120, status: "APPROVED", total: 5000, paymentStatus: "PARTIALLY_PAID" }] });
    expect(body.kitchenWorkload).toEqual([]);
    expect(body.inventory).toEqual({ lowStock: 0, expiringSoon: 0, expired: 0 });
    expect(body.money).toEqual({ outstanding: 4000, outstandingOrders: 1, overdue: { count: 0, amount: 0 } });
  });

  it("the kitchen role gets the workload only: no orders, no money, no inventory (the keys are absent, not zero)", async () => {
    const { tokens } = await kitchenWith("kitchen");
    const body = await (await call(dashboard, "dashboard", tokens.kitchen!.token)).json();
    expect(Object.keys(body).sort()).toEqual(["kitchenWorkload"]);
  });

  it("accounts sees orders and money; sales sees orders without prices or payment status", async () => {
    const { tokens } = await kitchenWith("accounts", "salesEvents");
    const accounts = await (await call(dashboard, "dashboard", tokens.accounts!.token)).json();
    expect(accounts.today.rows[0]).toMatchObject({ total: 5000, paymentStatus: "PARTIALLY_PAID" });
    expect(accounts.money).toBeDefined();
    const sales = await (await call(dashboard, "dashboard", tokens.salesEvents!.token)).json();
    expect(sales.today.rows[0]).not.toHaveProperty("total");
    expect(sales.today.rows[0]).not.toHaveProperty("paymentStatus");
    expect(sales).not.toHaveProperty("money");
  });

  it("the inventory team sees inventory and nothing about orders", async () => {
    const { tokens } = await kitchenWith("inventoryTeam");
    const body = await (await call(dashboard, "dashboard", tokens.inventoryTeam!.token)).json();
    expect(Object.keys(body).sort()).toEqual(["inventory"]);
  });

  it("refuses without a session", async () => {
    current.headers = new Headers();
    const res = await dashboard(new Request("http://catering.localhost/api/mobile/v1/dashboard"), undefined);
    expect(res.status).toBe(401);
  });
});

describe("notifications", () => {
  it("lists only the person's own in-app notifications with the unread count, and marks one or all read", async () => {
    const { org, order, tokens } = await kitchenWith("owner", "manager");
    const mine = (title: string, userId: string) =>
      prisma.notification.create({ data: { organizationId: org.id, recipientUserId: userId, channel: "IN_APP", event: "order.created", payload: { title, message: "m", orderId: order.id } } });
    const first = await mine("First", tokens.owner!.userId);
    await mine("Second", tokens.owner!.userId);
    await mine("Colleague's", tokens.manager!.userId);

    const list = await (await call(notifications, "notifications", tokens.owner!.token)).json();
    expect(list.unread).toBe(2);
    expect(list.items.map((i: { title: string }) => i.title).sort()).toEqual(["First", "Second"]);
    expect(list.items[0]).toMatchObject({ href: `/orders/${order.id}`, read: false });

    expect((await call(readNotifications, "notifications/read", tokens.owner!.token, { method: "POST", body: JSON.stringify({ id: first.id }) })).status).toBe(200);
    expect((await (await call(notifications, "notifications", tokens.owner!.token)).json()).unread).toBe(1);
    // Someone else's id is ignored, never marked.
    const colleague = await prisma.notification.findFirstOrThrow({ where: { recipientUserId: tokens.manager!.userId } });
    await call(readNotifications, "notifications/read", tokens.owner!.token, { method: "POST", body: JSON.stringify({ id: colleague.id }) });
    expect((await prisma.notification.findUniqueOrThrow({ where: { id: colleague.id } })).readAt).toBeNull();

    await call(readNotifications, "notifications/read", tokens.owner!.token, { method: "POST", body: JSON.stringify({}) });
    expect((await (await call(notifications, "notifications", tokens.owner!.token)).json()).unread).toBe(0);
    expect((await (await call(notifications, "notifications", tokens.manager!.token)).json()).unread).toBe(1);
  });
});
