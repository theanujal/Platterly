import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions), roles, orders, events and locations. Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { GET as listRoute } from "../orders/route";
import { GET as detailRoute } from "../orders/[id]/route";
import { GET as meRoute } from "../me/route";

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

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Orders Kitchen", slug: `mobo-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000777", email: "asha@example.test" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const order = (orderNumber: string, iso: string, extra: Record<string, unknown> = {}) =>
    prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: day(iso), eventEndDate: day(iso), total: 5000, advance: 1000, balance: 4000, paymentStatus: "PARTIALLY_PAID", adultCount: 100, totalParticipants: 100, ...extra } });
  return { org, customer, eventType, order };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobo-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobo-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

const list = async (token: string, query = "", extraHeaders: Record<string, string> = {}) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...extraHeaders });
  return listRoute(new Request(`http://catering.localhost/api/mobile/v1/orders${query}`, { headers: current.headers }), undefined);
};
const detail = async (token: string, id: string) => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return detailRoute(new Request(`http://catering.localhost/api/mobile/v1/orders/${id}`, { headers: current.headers }), { params: Promise.resolve({ id }) });
};

/** Two locations, multi-location on (plan allows it), and one order with its event at each. */
async function twoLocations(k: Awaited<ReturnType<typeof kitchen>>) {
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobo-test-${crypto.randomUUID()}`, name: "Mobile Orders Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: k.org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(k.org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: k.org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: k.org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const at = async (orderNumber: string, locationId: string) => {
    const order = await k.order(orderNumber, "2030-05-01");
    await prisma.event.create({ data: { organizationId: k.org.id, orderId: order.id, customerId: k.customer.id, eventTypeId: k.eventType.id, name: orderNumber, startDate: day("2030-05-01"), endDate: day("2030-05-01"), assignedKitchenId: locationId } });
    return order;
  };
  return { north: north!, south: south!, northOrder: await at("N-1", north!.id), southOrder: await at("S-1", south!.id) };
}

describe("GET /api/mobile/v1/orders", () => {
  it("lists newest first, 25 to a page, and says when there is another page", async () => {
    const k = await kitchen();
    // Each a second apart: two made in the same millisecond may list either way (#196).
    for (let i = 1; i <= 27; i++) await k.order(`P-${String(i).padStart(2, "0")}`, "2030-01-01", { createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, i)) });
    const owner = await person(k.org.id, "owner");
    const first = await (await list(owner)).json();
    expect(first.orders).toHaveLength(25);
    expect(first.orders[0].orderNumber).toBe("P-27");
    expect(first.hasMore).toBe(true);
    const second = await (await list(owner, "?page=2")).json();
    expect(second.orders.map((o: { orderNumber: string }) => o.orderNumber)).toEqual(["P-02", "P-01"]);
    expect(second.hasMore).toBe(false);
  });

  it("searches by order number or customer, and filters by status and by upcoming / past", async () => {
    const k = await kitchen();
    await k.order("OLD-1", "2020-01-01", { status: "COMPLETED" });
    await k.order("NEW-1", "2030-01-01", { status: "APPROVED" });
    const owner = await person(k.org.id, "owner");
    const numbers = async (query: string) => ((await (await list(owner, query)).json()).orders as { orderNumber: string }[]).map((o) => o.orderNumber);
    expect(await numbers("?search=new-1")).toEqual(["NEW-1"]);
    expect(await numbers("?search=asha")).toHaveLength(2);
    expect(await numbers("?status=COMPLETED")).toEqual(["OLD-1"]);
    expect(await numbers("?when=upcoming")).toEqual(["NEW-1"]);
    // An unknown filter value is ignored, never passed to the database.
    expect(await numbers("?status=NOPE&when=nope")).toHaveLength(2);
    // Past matches the web's Past view: an open past order whose menu approval is still outstanding (Sharath, 2026-12-01).
    const waiting = await k.order("OLD-2", "2020-01-02", { status: "APPROVED" });
    const event = await prisma.event.create({ data: { organizationId: k.org.id, orderId: waiting.id, customerId: k.customer.id, eventTypeId: k.eventType.id, name: "OLD-2", startDate: day("2020-01-02"), endDate: day("2020-01-02") } });
    await prisma.menuSelection.create({ data: { organizationId: k.org.id, eventId: event.id, status: "SENT_TO_CUSTOMER" } });
    await k.order("OLD-3", "2020-01-03", { status: "APPROVED" });
    expect(await numbers("?when=past")).toEqual(["OLD-2"]);
  });

  it("shows prices and payment status only to roles holding orderPrices / paymentDetails; the kitchen role can't list orders", async () => {
    const k = await kitchen();
    await k.order("M-1", "2030-01-01");
    const accounts = (await (await list(await person(k.org.id, "accounts"))).json()).orders[0];
    expect(accounts).toMatchObject({ orderNumber: "M-1", customerName: "Asha Rao", guests: 100, total: 5000, paymentStatus: "PARTIALLY_PAID" });
    const sales = (await (await list(await person(k.org.id, "salesEvents"))).json()).orders[0];
    expect(sales).not.toHaveProperty("total");
    expect(sales).not.toHaveProperty("paymentStatus");
    expect(sales).not.toHaveProperty("customerPhone");
    expect((await list(await person(k.org.id, "kitchen"))).status).toBe(403);
  });

  it("lists only the active location's orders: the owner's pick, or the location a member is held to", async () => {
    const k = await kitchen();
    const { north, south } = await twoLocations(k);
    const owner = await person(k.org.id, "owner");
    const numbers = async (token: string, headers: Record<string, string> = {}) => ((await (await list(token, "", headers)).json()).orders as { orderNumber: string }[]).map((o) => o.orderNumber).sort();
    expect(await numbers(owner)).toEqual(["N-1", "S-1"]);
    expect(await numbers(owner, { "x-caterly-location": north.id })).toEqual(["N-1"]);
    const heldSouth = await person(k.org.id, "manager", south.id);
    expect(await numbers(heldSouth, { "x-caterly-location": north.id })).toEqual(["S-1"]);
  });
});

describe("GET /api/mobile/v1/orders/:id", () => {
  it("someone who can edit orders gets the customer's contact; a view-only role doesn't; money follows the sensitive keys", async () => {
    const k = await kitchen();
    const order = await k.order("D-1", "2030-02-03", { venue: "Sri Hall", eventAddress: "12 MG Road", childBelow5Count: 5 });
    const sales = await (await detail(await person(k.org.id, "salesEvents"), order.id)).json();
    expect(sales).toMatchObject({ id: order.id, orderNumber: "D-1", status: "PENDING_REVIEW", customer: { name: "Asha Rao", phone: "+919800000777", email: "asha@example.test" }, eventTypeName: "Wedding", venue: "Sri Hall", eventAddress: "12 MG Road", eventStartDate: "2030-02-03T00:00:00.000Z", guests: { total: 100, adults: 100, below5: 5, from5to10: 0 } });
    expect(sales).not.toHaveProperty("money");
    const accounts = await (await detail(await person(k.org.id, "accounts"), order.id)).json();
    expect(accounts.customer).toEqual({ name: "Asha Rao" });
    expect(accounts).not.toHaveProperty("eventAddress");
    expect(accounts.money).toEqual({ total: 5000, advance: 1000, balance: 4000, paymentStatus: "PARTIALLY_PAID" });
  });

  it("lists the tax only with the order-prices key, and has no tax key for an order from before W6", async () => {
    const k = await kitchen();
    const taxed = await k.order("T-1", "2030-02-03", { total: 1082.5, taxTotal: 82.5, taxExtra: true, taxLines: [{ name: "Sales tax", rate: 8.25, number: "TX-1", amount: 82.5 }] });
    const old = await k.order("T-2", "2030-02-04");
    const token = await person(k.org.id, "accounts");
    expect((await (await detail(token, taxed.id)).json()).money).toMatchObject({ total: 1082.5, tax: [{ name: "Sales tax", rate: 8.25, amount: 82.5 }] });
    expect((await (await detail(token, old.id)).json()).money).not.toHaveProperty("tax");
    expect(await (await detail(await person(k.org.id, "salesEvents"), taxed.id)).json()).not.toHaveProperty("money");
  });

  it("404 for another kitchen's order or one at a location the person is held away from; 403 for a role with no order access", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const theirs = await other.order("T-1", "2030-01-01");
    const owner = await person(k.org.id, "owner");
    expect((await detail(owner, theirs.id)).status).toBe(404);
    const { south, northOrder } = await twoLocations(k);
    expect((await detail(await person(k.org.id, "manager", south.id), northOrder.id)).status).toBe(404);
    expect((await detail(await person(k.org.id, "kitchen"), northOrder.id)).status).toBe(403);
  });
});

describe("GET /api/mobile/v1/me tells the app which tabs to show", () => {
  it("orders, kitchen, staffing, team and stock access follow the role", async () => {
    const k = await kitchen();
    const can = async (role: string) => {
      current.headers = new Headers({ authorization: `Bearer ${await person(k.org.id, role)}` });
      return (await (await meRoute(new Request("http://catering.localhost/api/mobile/v1/me", { headers: current.headers }), undefined)).json()).can;
    };
    expect(await can("owner")).toEqual({ orders: true, kitchen: true, staffing: true, team: true, stock: true, finance: true, reports: true });
    expect(await can("kitchen")).toEqual({ orders: false, kitchen: true, staffing: true, team: false, stock: false, finance: false, reports: false });
    expect(await can("accounts")).toEqual({ orders: true, kitchen: false, staffing: false, team: false, stock: false, finance: true, reports: true });
  });
});
