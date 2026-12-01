import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions), roles, locked menus, orders and invoices; the web's own PDF routes. Stood in for: Next's request scope.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { GET as kitchenPdf } from "../kitchen/[id]/pdf/route";
import { GET as invoicePdf } from "../invoices/[id]/pdf/route";
import { GET as orderRoute } from "../orders/[id]/route";

const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

const today = new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()));

/** A kitchen with one order, its locked menu (a lunch of one dish) and an issued invoice. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile PDF Kitchen", slug: `mobf-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000444" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber: "F-1", eventStartDate: today, eventEndDate: today, totalParticipants: 50, total: 5000, balance: 5000 } });
  const event = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: "F-1", startDate: today, endDate: today, guestCount: 50 } });
  const meal = await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: today, mealType: "LUNCH" } });
  await prisma.orderItem.create({ data: { orderId: order.id, mealPlanEntryId: meal.id, itemType: "MENU_ITEM", name: "Veg Biryani", unitPrice: 0 } });
  const menu = await prisma.menuSelection.create({ data: { organizationId: org.id, eventId: event.id, status: "FINAL_LOCKED" } });
  const invoice = await prisma.invoice.create({ data: { organizationId: org.id, orderId: order.id, number: "INV-F-1", status: "SENT", customerName: "Asha Rao", businessName: "Mobile PDF Kitchen", total: 5000 } });
  return { org, order, menu, invoice };
}

async function person(organizationId: string, role: string) {
  const user = await prisma.user.create({ data: { id: `mobf-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobf-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

const get = (route: (r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>, path: string, token: string, id: string) => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return route(new Request(`http://catering.localhost/api/mobile/v1/${path}`, { headers: current.headers }), { params: Promise.resolve({ id }) });
};

describe("GET /api/mobile/v1/kitchen/:id/pdf", () => {
  it("gives the kitchen sheet PDF to a role holding kitchen:viewPdf; 403 without it; 404 for another kitchen's menu", async () => {
    const k = await kitchen();
    const res = await get(kitchenPdf, `kitchen/${k.menu.id}/pdf`, await person(k.org.id, "kitchen"), k.menu.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(new TextDecoder().decode((await res.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
    expect((await get(kitchenPdf, `kitchen/${k.menu.id}/pdf`, await person(k.org.id, "accounts"), k.menu.id)).status).toBe(403);
    const other = await kitchen();
    expect((await get(kitchenPdf, `kitchen/${other.menu.id}/pdf`, await person(k.org.id, "kitchen"), other.menu.id)).status).toBe(404);
  });
});

describe("GET /api/mobile/v1/invoices/:id/pdf", () => {
  it("gives the invoice PDF only to a role holding invoices:view and commercialDocuments; the order page links it only for them", async () => {
    const k = await kitchen();
    const accounts = await person(k.org.id, "accounts");
    const res = await get(invoicePdf, `invoices/${k.invoice.id}/pdf`, accounts, k.invoice.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    const sales = await person(k.org.id, "salesEvents");
    expect((await get(invoicePdf, `invoices/${k.invoice.id}/pdf`, sales, k.invoice.id)).status).toBe(403);

    expect((await (await get(orderRoute, `orders/${k.order.id}`, accounts, k.order.id)).json()).invoice).toEqual({ id: k.invoice.id, number: "INV-F-1" });
    expect(await (await get(orderRoute, `orders/${k.order.id}`, sales, k.order.id)).json()).not.toHaveProperty("invoice");
  });
});
