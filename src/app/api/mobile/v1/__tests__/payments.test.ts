import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Mobile plan, Phase 3 step 1: customer payments. Real auth (bearer sessions), roles, orders and the real payment module (row lock, balance,
// receipts, audit, payment links and their tokens). Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { GET as orderRoute } from "../orders/[id]/route";
import { POST as recordRoute } from "../orders/[id]/payments/route";
import { POST as linkRoute } from "../orders/[id]/payment-link/route";
import { POST as confirmRoute } from "../payments/[id]/confirm/route";
import { POST as rejectRoute } from "../payments/[id]/reject/route";
import { GET as overdueRoute } from "../overdue-payments/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.invoice.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.payment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/** Two locations (multi-location on). North: a ₹5,000 order sent to the kitchen, ₹1,000 paid, its event two days ago (overdue). South: the same, today. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Payments", slug: `mobp-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobp-test-${crypto.randomUUID()}`, name: "Mobile Payments Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000777" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const today = todayStartInZone(new Date(), await getTenantTimeZone(org.id));
  const at = async (orderNumber: string, locationId: string, day: Date) => {
    const order = await prisma.order.create({
      data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: day, eventEndDate: day, total: 5000, advance: 1000, balance: 4000, paymentStatus: "PARTIALLY_PAID", status: "SENT_TO_KITCHEN", totalParticipants: 100, venue: "Sri Hall" },
    });
    await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: orderNumber, startDate: day, endDate: day, assignedKitchenId: locationId, guestCount: 100 } });
    await prisma.payment.create({ data: { organizationId: org.id, orderId: order.id, amount: 1000, type: "ADVANCE", method: "CASH", source: "MANUAL", status: "CONFIRMED", receivedAt: day, confirmedAt: day } });
    return order;
  };
  return { org, north, south, overdue: await at("N-1", north!.id, new Date(today.getTime() - 2 * 86_400_000)), current: await at("S-1", south!.id, today) };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobp-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobp-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, id = "", body?: unknown) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) });
  const request = new Request(`http://catering.localhost/api/mobile/v1/${path}`, { method: body === undefined ? "GET" : "POST", headers: current.headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return route(request, { params: Promise.resolve({ id }) });
};
const record = (token: string, orderId: string, body: unknown) => call(recordRoute, token, `orders/${orderId}/payments`, orderId, body);
const link = (token: string, orderId: string, body: unknown) => call(linkRoute, token, `orders/${orderId}/payment-link`, orderId, body);
const claim = (organizationId: string, orderId: string, amount = 500) =>
  prisma.payment.create({ data: { organizationId, orderId, amount, type: "PARTIAL", method: "UPI", source: "UPI_QR", status: "PENDING", receivedAt: new Date() } });

describe("GET /api/mobile/v1/orders/:id (the payments panel)", () => {
  it("lists the order's payments and what the person may do, only for the paymentDetails key on the full order page", async () => {
    const k = await kitchen();
    const pending = await claim(k.org.id, k.overdue.id);
    const owner = await (await call(orderRoute, await person(k.org.id, "owner"), `orders/${k.overdue.id}`, k.overdue.id)).json();
    expect(owner.payments.can).toEqual({ record: true, manage: true });
    expect(owner.payments.recordBlocked).toBe(false);
    expect(owner.payments.rows.map((r: { amount: number; status: string }) => [r.amount, r.status]).sort()).toEqual([
      [1000, "CONFIRMED"],
      [500, "PENDING"],
    ]);
    expect(owner.payments.rows.find((r: { id: string }) => r.id === pending.id)).toMatchObject({ method: "UPI", source: "UPI_QR", type: "PARTIAL", reference: null, receiptNumber: null });
    // The manager may record payments but has no paymentDetails key; Accounts has the key but only the restricted order view (as on the web).
    for (const role of ["manager", "accounts"]) expect(await (await call(orderRoute, await person(k.org.id, role), `orders/${k.overdue.id}`, k.overdue.id)).json()).not.toHaveProperty("payments");
  });

  it("says recording is blocked until the customer approves", async () => {
    const k = await kitchen();
    await prisma.order.update({ where: { id: k.overdue.id }, data: { status: "PENDING_REVIEW" } });
    expect((await (await call(orderRoute, await person(k.org.id, "owner"), `orders/${k.overdue.id}`, k.overdue.id)).json()).payments.recordBlocked).toBe(true);
  });
});

describe("POST /api/mobile/v1/orders/:id/payments (record a payment)", () => {
  it("records a cash payment through the shared change: the order's balance follows, a receipt is issued", async () => {
    const k = await kitchen();
    const accounts = await person(k.org.id, "accounts");
    await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { locale: "hi" } }); // a Hindi user still gets English (Task 6)
    const res = await record(accounts, k.overdue.id, { amount: 1500, type: "PARTIAL", method: "CASH", receivedAt: "2026-11-30", reference: " cash at venue " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ message: "Payment recorded." });
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: k.overdue.id, amount: 1500 }, include: { receipt: true } });
    expect(payment).toMatchObject({ method: "CASH", source: "MANUAL", status: "CONFIRMED", reference: "cash at venue" });
    expect(payment.receivedAt.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(payment.receipt).not.toBeNull();
    const order = await prisma.order.findUniqueOrThrow({ where: { id: k.overdue.id } });
    expect([Number(order.advance), Number(order.balance)]).toEqual([2500, 2500]);
  });

  it("files the payment under the order's live invoice", async () => {
    const k = await kitchen();
    const invoice = await prisma.invoice.create({ data: { organizationId: k.org.id, orderId: k.overdue.id, number: "INV-N-1", status: "SENT", customerName: "Asha Rao", businessName: "Mobile Payments", total: 5000 } });
    expect((await record(await person(k.org.id, "owner"), k.overdue.id, { amount: 100, type: "PARTIAL", method: "UPI" })).status).toBe(200);
    expect((await prisma.payment.findFirstOrThrow({ where: { orderId: k.overdue.id, amount: 100 } })).invoiceId).toBe(invoice.id);
  });

  it("refuses (422) a bad type or method, a bad date, more than the balance, and an order the customer hasn't approved; writes nothing", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    // A Hindi user: the app's API still answers in today's English (Languages L2 invoices, Task 6); the app words its own errors.
    await prisma.user.updateMany({ where: { id: { in: userIds } }, data: { locale: "hi" } });
    const refused = async (body: unknown, message: string) => {
      const res = await record(owner, k.overdue.id, body);
      expect(res.status).toBe(422);
      expect((await res.json()).error.message).toBe(message);
    };
    await refused({ amount: 100, type: "GIFT", method: "CASH" }, "Choose a payment type and method.");
    await refused({ amount: 100, type: "PARTIAL", method: "CASH", receivedAt: "yesterday" }, "Pick the date the payment was received.");
    await refused({ amount: 4001, type: "FINAL", method: "CASH" }, "That is more than the balance of ₹4,000.");
    await refused({ amount: "abc", type: "FINAL", method: "CASH" }, "Enter an amount greater than zero.");
    await prisma.order.update({ where: { id: k.overdue.id }, data: { status: "PENDING_REVIEW" } });
    await refused({ amount: 100, type: "PARTIAL", method: "CASH" }, "Payments can be recorded once the customer approves the menu.");
    expect(await prisma.payment.count({ where: { orderId: k.overdue.id } })).toBe(1);
  });

  it("403 without payments:create or without the paymentDetails key; 404 for another location or kitchen", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const body = { amount: 100, type: "PARTIAL", method: "CASH" };
    expect((await record(await person(k.org.id, "kitchen"), k.overdue.id, body)).status).toBe(403);
    expect((await record(await person(k.org.id, "manager"), k.overdue.id, body)).status).toBe(403);
    expect((await record(await person(k.org.id, "accounts", k.south.id), k.overdue.id, body)).status).toBe(404);
    expect((await record(await person(k.org.id, "owner"), other.overdue.id, body)).status).toBe(404);
    expect(await prisma.payment.count({ where: { orderId: { in: [k.overdue.id, other.overdue.id] } } })).toBe(2);
  });
});

describe("POST /api/mobile/v1/orders/:id/payment-link", () => {
  it("makes a link for the balance or a custom amount, with a QR to scan", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    const balance = await (await link(owner, k.overdue.id, { kind: "BALANCE" })).json();
    expect(balance.amount).toBe(4000);
    expect(balance.url).toMatch(/\/pay\/[^/]+$/);
    expect(balance.qr).toMatch(/^data:image\/png;base64,/);
    expect((await (await link(owner, k.overdue.id, { kind: "CUSTOM", amount: 250 })).json()).amount).toBe(250);
    expect(await prisma.paymentLink.count({ where: { orderId: k.overdue.id } })).toBe(2);
  });

  it("refuses an unknown kind or too much (422), a role without the key (403), another location (404)", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    expect((await link(owner, k.overdue.id, { kind: "TIP" })).status).toBe(422);
    const tooMuch = await link(owner, k.overdue.id, { kind: "CUSTOM", amount: 9000 });
    expect(tooMuch.status).toBe(422);
    expect((await tooMuch.json()).error.message).toBe("That is more than the balance of ₹4,000.");
    expect((await link(await person(k.org.id, "manager"), k.overdue.id, { kind: "BALANCE" })).status).toBe(403);
    expect((await link(await person(k.org.id, "accounts", k.south.id), k.overdue.id, { kind: "BALANCE" })).status).toBe(404);
    expect(await prisma.paymentLink.count({ where: { orderId: k.overdue.id } })).toBe(0);
  });
});

describe("POST /api/mobile/v1/payments/:id/confirm and /reject (a customer's UPI claim)", () => {
  it("confirm counts the claim toward the balance; reject marks it failed", async () => {
    const k = await kitchen();
    const accounts = await person(k.org.id, "accounts");
    const first = await claim(k.org.id, k.overdue.id);
    const confirmed = await call(confirmRoute, accounts, `payments/${first.id}/confirm`, first.id, {});
    expect(confirmed.status).toBe(200);
    expect(await confirmed.json()).toEqual({ message: "Payment confirmed." });
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: k.overdue.id } })).advance)).toBe(1500);
    const second = await claim(k.org.id, k.overdue.id);
    expect((await call(rejectRoute, accounts, `payments/${second.id}/reject`, second.id, {})).status).toBe(200);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: second.id } })).status).toBe("FAILED");
  });

  it("refuses a payment that isn't a waiting claim (422), a role without payments:manage (403), another location or kitchen (404)", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const owner = await person(k.org.id, "owner");
    const cash = await prisma.payment.findFirstOrThrow({ where: { orderId: k.overdue.id } });
    const notClaim = await call(rejectRoute, owner, `payments/${cash.id}/reject`, cash.id, {});
    expect(notClaim.status).toBe(422);
    expect((await notClaim.json()).error.message).toBe("Only a payment that is awaiting confirmation can be rejected.");
    const pending = await claim(k.org.id, k.overdue.id);
    expect((await call(confirmRoute, await person(k.org.id, "manager"), `payments/${pending.id}/confirm`, pending.id, {})).status).toBe(403);
    expect((await call(confirmRoute, await person(k.org.id, "accounts", k.south.id), `payments/${pending.id}/confirm`, pending.id, {})).status).toBe(404);
    const elsewhere = await claim(other.org.id, other.overdue.id);
    expect((await call(confirmRoute, owner, `payments/${elsewhere.id}/confirm`, elsewhere.id, {})).status).toBe(404);
    expect((await call(rejectRoute, owner, `payments/${elsewhere.id}/reject`, elsewhere.id, {})).status).toBe(404);
    expect((await prisma.payment.findMany({ where: { id: { in: [pending.id, elsewhere.id] } } })).map((p) => p.status)).toEqual(["PENDING", "PENDING"]);
  });
});

describe("GET /api/mobile/v1/overdue-payments", () => {
  it("lists finished events still owing, with what the person may do; held members see their location only", async () => {
    const k = await kitchen();
    const owner = await (await call(overdueRoute, await person(k.org.id, "owner"), "overdue-payments")).json();
    expect(owner.can).toEqual({ record: true, openOrders: true });
    expect(owner.rows).toEqual([
      expect.objectContaining({ id: k.overdue.id, orderNumber: "N-1", customer: { name: "Asha Rao", phone: "+919800000777" }, total: 5000, paid: 1000, balance: 4000, daysOverdue: 2, venue: "Sri Hall" }),
    ]);
    expect((await (await call(overdueRoute, await person(k.org.id, "accounts"), "overdue-payments")).json()).can).toEqual({ record: true, openOrders: false });
    expect((await (await call(overdueRoute, await person(k.org.id, "accounts", k.south.id), "overdue-payments")).json()).rows).toEqual([]);
    for (const role of ["manager", "kitchen", "staff"]) expect((await call(overdueRoute, await person(k.org.id, role), "overdue-payments")).status).toBe(403);
  });
});
