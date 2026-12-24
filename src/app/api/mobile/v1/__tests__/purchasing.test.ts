import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Purchasing and stock alerts (mobile plan, Phase 3 step 4, full web set). Real auth (bearer sessions), roles, suppliers, inventory, purchase
// orders, receipts, batches and supplier payments through the shared module functions. Stood in for: Next's request scope.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { todayDate } from "@/modules/inventory/batches";
import { GET as listRoute, POST as createRoute } from "../purchasing/route";
import { GET as formRoute } from "../purchasing/form/route";
import { GET as orderRoute, PUT as editRoute, DELETE as deleteRoute } from "../purchasing/[id]/route";
import { POST as orderedRoute } from "../purchasing/[id]/ordered/route";
import { POST as cancelRoute } from "../purchasing/[id]/cancel/route";
import { POST as receiveRoute } from "../purchasing/[id]/receipts/route";
import { GET as supplierRoute } from "../suppliers/[id]/route";
import { POST as payRoute } from "../suppliers/[id]/payments/route";
import { DELETE as unpayRoute } from "../supplier-payments/[id]/route";
import { GET as alertsRoute } from "../stock-alerts/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  // Stock rows point at the items, so they go before the business (its cascade would hit purchase_order_item first).
  await prisma.goodsReceipt.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.purchaseOrder.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/**
 * Two locations. Supplier Fresh Farms provides Rice (shared, 2 kg, alert at 5) and Milk (North, tracks expiry, 0 l, alert at 2). Sugar (South,
 * 10 kg) is not mapped to the supplier. Milk has an expired batch. Draft PO-0001 at North: Rice 10 kg.
 */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Purchasing", slug: `mobp-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobp-test-${crypto.randomUUID()}`, name: "Mobile Purchasing Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const supplier = await prisma.supplier.create({ data: { organizationId: org.id, name: "Fresh Farms", phone: "+919800000777" } });
  const item = (name: string, unit: string, stockCount: number, lowStockThreshold: number | null, kitchenId: string | null, tracksExpiry = false) =>
    prisma.inventory.create({ data: { organizationId: org.id, name, category: "Dry goods", unit, stockCount, lowStockThreshold, kitchenId, tracksExpiry } });
  const rice = await item("Rice", "kg", 2, 5, null);
  const milk = await item("Milk", "l", 0, 2, north!.id, true);
  const sugar = await item("Sugar", "kg", 10, null, south!.id);
  await prisma.supplierItem.createMany({ data: [rice, milk].map((i) => ({ organizationId: org.id, supplierId: supplier.id, inventoryId: i.id })) });
  await prisma.stockBatch.create({ data: { organizationId: org.id, inventoryId: milk.id, source: "OPENING", originalQuantity: 1, remainingQuantity: 1, expiryDate: new Date("2020-01-01T00:00:00Z") } });
  const draft = await prisma.purchaseOrder.create({ data: { organizationId: org.id, number: "PO-0001", supplierId: supplier.id, status: "DRAFT", kitchenId: north!.id, items: { create: [{ inventoryId: rice.id, quantity: 10, unitCost: 0 }] } } });
  return { org, north: north!, south: south!, supplier, rice, milk, sugar, draft };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobp-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobp-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, id = "", init: { method?: string; body?: unknown } = {}) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}) });
  const request = new Request(`http://catering.localhost/api/mobile/v1/${path}`, { method: init.method ?? "GET", headers: current.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  return route(request, { params: Promise.resolve({ id }) });
};
const post = (route: Route, token: string, path: string, id: string, body: unknown = {}) => call(route, token, path, id, { method: "POST", body });
// The app's own "today" (the local calendar day). A UTC date here was a day behind between 00:00 and 05:30 IST, so the receipt was refused as before the order.
const today = () => todayDate().toISOString().slice(0, 10);

describe("purchase orders in the app", () => {
  it("the whole flow: create, edit, send, receive (expiry and cost), then the order page and the supplier's balance and payments", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");

    const refused = await post(createRoute, owner, "purchasing", "", { supplierId: k.supplier.id, notes: "", items: [{ inventoryId: k.sugar.id, quantity: 1 }] });
    expect(refused.status).toBe(422);
    expect((await refused.json()).error.message).toMatch(/Products Supplied/);

    const created = await post(createRoute, owner, "purchasing", "", { supplierId: k.supplier.id, notes: "Morning delivery", items: [{ inventoryId: k.rice.id, quantity: 5 }] });
    expect(created.status).toBe(200);
    const { id } = await created.json();
    expect((await call(editRoute, owner, `purchasing/${id}`, id, { method: "PUT", body: { supplierId: k.supplier.id, notes: "Morning delivery", items: [{ inventoryId: k.rice.id, quantity: 5 }, { inventoryId: k.milk.id, quantity: 4 }] } })).status).toBe(200);

    const draft = await (await call(orderRoute, owner, `purchasing/${id}`, id)).json();
    expect(draft.status).toBe("DRAFT");
    expect(draft.whatsapp.link).toMatch(/^https:\/\/wa\.me\/919800000777\?text=/);
    expect(draft.can).toEqual({ edit: true, delete: true, receive: true, costs: true });

    // Receiving a draft is refused; send it first.
    const line = (name: string) => draft.lines.find((l: { name: string }) => l.name === name);
    const receipt = (key: string, lines: unknown[]) => ({ idempotencyKey: key, receivedDate: today(), invoiceNumber: "INV-9", notes: "", lines });
    expect((await post(receiveRoute, owner, `purchasing/${id}/receipts`, id, receipt("k0", [{ itemId: line("Rice").id, quantity: 5, unitCost: 50 }]))).status).toBe(422);
    expect((await post(orderedRoute, owner, `purchasing/${id}/ordered`, id)).status).toBe(200);
    expect((await post(orderedRoute, owner, `purchasing/${id}/ordered`, id)).status).toBe(422);

    // Milk tracks expiry: without a date it is refused, with one it books.
    const noExpiry = await post(receiveRoute, owner, `purchasing/${id}/receipts`, id, receipt("k1", [{ itemId: line("Milk").id, quantity: 4, unitCost: 60 }]));
    expect(noExpiry.status).toBe(422);
    expect((await noExpiry.json()).error.message).toMatch(/expiry/i);
    const lines = [{ itemId: line("Rice").id, quantity: 5, unitCost: 50 }, { itemId: line("Milk").id, quantity: 4, unitCost: 60, expiryDate: "2099-01-01", lotNumber: "L7" }];
    const booked = await post(receiveRoute, owner, `purchasing/${id}/receipts`, id, receipt("k2", lines));
    expect(await booked.json()).toEqual({ status: "RECEIVED", duplicate: false });
    // The same submission again (a retry) adds nothing.
    expect(await (await post(receiveRoute, owner, `purchasing/${id}/receipts`, id, receipt("k2", lines))).json()).toEqual({ status: "RECEIVED", duplicate: true });
    expect(Number((await prisma.inventory.findUniqueOrThrow({ where: { id: k.rice.id } })).stockCount)).toBe(7);

    const page = await (await call(orderRoute, owner, `purchasing/${id}`, id)).json();
    expect(page.receivedValue).toBe(490);
    expect(page.receipts).toHaveLength(1);
    expect(page.receipts[0].lines.find((l: { name: string }) => l.name === "Milk")).toMatchObject({ quantity: 4, unitCost: 60, expiryDate: "2099-01-01", lotNumber: "L7" });
    expect(page).not.toHaveProperty("whatsapp");

    const listed = (await (await call(listRoute, owner, "purchasing?status=RECEIVED")).json()).orders;
    expect(listed).toEqual([expect.objectContaining({ id, status: "RECEIVED", supplierName: "Fresh Farms", itemCount: 2, value: { kind: "received", amount: 490 } })]);

    const supplierPath = `suppliers/${k.supplier.id}`;
    expect((await (await call(supplierRoute, owner, supplierPath, k.supplier.id)).json()).balance).toEqual({ received: 490, paid: 0, outstanding: 490 });
    expect((await post(payRoute, owner, `${supplierPath}/payments`, k.supplier.id, { amount: 0, paidAt: today(), method: "CASH" })).status).toBe(422);
    expect((await post(payRoute, owner, `${supplierPath}/payments`, k.supplier.id, { amount: 200, paidAt: today(), method: "UPI", note: "Part" })).status).toBe(200);
    const money = await (await call(supplierRoute, owner, supplierPath, k.supplier.id)).json();
    expect(money.balance.outstanding).toBe(290);
    expect(money.payments).toEqual([expect.objectContaining({ amount: 200, method: "UPI", note: "Part", paidAt: today() })]);
    expect((await call(unpayRoute, owner, `supplier-payments/${money.payments[0].id}`, money.payments[0].id, { method: "DELETE" })).status).toBe(200);
    expect((await (await call(supplierRoute, owner, supplierPath, k.supplier.id)).json()).balance.outstanding).toBe(490);
  });

  it("sends the units used abroad, and books 2.5 of 40 lb (W5)", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    await prisma.inventory.update({ where: { id: k.rice.id }, data: { unit: "lb" } });
    await prisma.inventory.update({ where: { id: k.milk.id }, data: { unit: "fl oz", tracksExpiry: false } });
    const { id } = await (await post(createRoute, owner, "purchasing", "", { supplierId: k.supplier.id, notes: "", items: [{ inventoryId: k.rice.id, quantity: 40 }, { inventoryId: k.milk.id, quantity: 2.5 }] })).json();
    const draft = await (await call(orderRoute, owner, `purchasing/${id}`, id)).json();
    expect(draft.lines.map((l: { quantity: number; unit: string }) => `${l.quantity} ${l.unit}`).sort()).toEqual(["2.5 fl oz", "40 lb"]);
    expect(draft.whatsapp.message).toContain("40 lb");
    await post(orderedRoute, owner, `purchasing/${id}/ordered`, id);
    const itemId = draft.lines.find((l: { unit: string }) => l.unit === "lb").id;
    expect((await post(receiveRoute, owner, `purchasing/${id}/receipts`, id, { idempotencyKey: "w5", receivedDate: today(), invoiceNumber: "", notes: "", lines: [{ itemId, quantity: 2.5, unitCost: 1 }] })).status).toBe(200);
    const page = await (await call(orderRoute, owner, `purchasing/${id}`, id)).json();
    expect(page.lines.find((l: { unit: string }) => l.unit === "lb")).toMatchObject({ receivedQuantity: 2.5, remaining: 37.5 });
    const alerts = JSON.stringify(await (await call(alertsRoute, owner, "stock-alerts")).json());
    expect(alerts).toContain('"unit":"lb"');
  });

  it("cancel and delete follow the web's status rules", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    const id = k.draft.id;
    expect((await post(cancelRoute, owner, `purchasing/${id}/cancel`, id)).status).toBe(200);
    expect((await post(orderedRoute, owner, `purchasing/${id}/ordered`, id)).status).toBe(422);
    expect((await call(deleteRoute, owner, `purchasing/${id}`, id, { method: "DELETE" })).status).toBe(200);
    expect(await prisma.purchaseOrder.count({ where: { id } })).toBe(0);
  });

  it("without the supplierCosts key no price leaves the server, and nothing can be received or paid", async () => {
    const k = await kitchen();
    const manager = await person(k.org.id, "manager");
    await prisma.purchaseOrderItem.updateMany({ where: { purchaseOrderId: k.draft.id }, data: { unitCost: 40 } });
    const row = (await (await call(listRoute, manager, "purchasing")).json()).orders[0];
    expect(row).not.toHaveProperty("value");
    const page = await (await call(orderRoute, manager, `purchasing/${k.draft.id}`, k.draft.id)).json();
    expect(page).not.toHaveProperty("total");
    expect(page).not.toHaveProperty("receivedValue");
    for (const l of page.lines) {
      expect(l).not.toHaveProperty("unitCost");
      expect(l).not.toHaveProperty("lastCost");
    }
    expect(page.can).toEqual({ edit: true, delete: false, receive: false, costs: false });
    expect((await post(receiveRoute, manager, `purchasing/${k.draft.id}/receipts`, k.draft.id, {})).status).toBe(403);
    expect((await call(supplierRoute, manager, `suppliers/${k.supplier.id}`, k.supplier.id)).status).toBe(403);
    expect((await post(payRoute, manager, `suppliers/${k.supplier.id}/payments`, k.supplier.id, { amount: 1, paidAt: today() })).status).toBe(403);
    // The owner, who holds the key, sees the price.
    const owner = await person(k.org.id, "owner");
    expect((await (await call(orderRoute, owner, `purchasing/${k.draft.id}`, k.draft.id)).json()).total).toBe(400);
  });

  it("another business's ids are 404 on every route, and a member held to South gets 404 on North's order", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const owner = await person(k.org.id, "owner");
    const po = other.draft.id;
    expect((await call(orderRoute, owner, `purchasing/${po}`, po)).status).toBe(404);
    expect((await call(editRoute, owner, `purchasing/${po}`, po, { method: "PUT", body: {} })).status).toBe(404);
    expect((await call(deleteRoute, owner, `purchasing/${po}`, po, { method: "DELETE" })).status).toBe(404);
    for (const [route, kind] of [[orderedRoute, "ordered"], [cancelRoute, "cancel"], [receiveRoute, "receipts"]] as const) expect((await post(route, owner, `purchasing/${po}/${kind}`, po)).status).toBe(404);
    expect((await call(supplierRoute, owner, `suppliers/${other.supplier.id}`, other.supplier.id)).status).toBe(404);
    expect((await post(payRoute, owner, `suppliers/${other.supplier.id}/payments`, other.supplier.id, { amount: 1, paidAt: today() })).status).toBe(404);
    const payment = await prisma.supplierPayment.create({ data: { organizationId: other.org.id, supplierId: other.supplier.id, amount: 5, paidAt: new Date() } });
    expect((await call(unpayRoute, owner, `supplier-payments/${payment.id}`, payment.id, { method: "DELETE" })).status).toBe(404);
    expect(await prisma.purchaseOrder.count({ where: { id: po, status: "DRAFT" } })).toBe(1);

    const southStock = await person(k.org.id, "inventoryTeam", k.south.id);
    expect((await call(orderRoute, southStock, `purchasing/${k.draft.id}`, k.draft.id)).status).toBe(404);
    expect((await post(orderedRoute, southStock, `purchasing/${k.draft.id}/ordered`, k.draft.id)).status).toBe(404);
    expect((await (await call(listRoute, southStock, "purchasing")).json()).orders).toEqual([]);
  });

  it("roles without inventory:view are refused; the form needs create or edit", async () => {
    const k = await kitchen();
    const cook = await person(k.org.id, "kitchen");
    for (const [route, path] of [[listRoute, "purchasing"], [formRoute, "purchasing/form"], [alertsRoute, "stock-alerts"]] as const) expect((await call(route, cook, path)).status).toBe(403);
    expect((await call(orderRoute, cook, `purchasing/${k.draft.id}`, k.draft.id)).status).toBe(403);
  });
});

describe("the order form and stock alerts", () => {
  it("form: active suppliers, the location's items, Products Supplied, and Reorder low stock suggestions", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    const form = await (await call(formRoute, owner, "purchasing/form?from=low-stock", "", { method: "GET" })).json();
    expect(form.suppliers).toEqual([{ id: k.supplier.id, name: "Fresh Farms" }]);
    expect(form.items.map((i: { name: string }) => i.name)).toEqual(["Milk", "Rice", "Sugar"]);
    expect(form.supplierProducts[k.supplier.id].sort()).toEqual([k.rice.id, k.milk.id].sort());
    // Same rule as the web: twice the alert, less what is in stock, at least 1.
    expect(form.suggested).toEqual(expect.arrayContaining([{ inventoryId: k.rice.id, quantity: 8 }, { inventoryId: k.milk.id, quantity: 4 }]));
  });

  it("stock alerts: expired, out of stock and low, worst first, for the active location", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    const body = await (await call(alertsRoute, owner, "stock-alerts")).json();
    expect(body.can).toEqual({ reorder: true });
    expect(body.items.map((i: { name: string; level: string | null; expiry: string | null }) => [i.name, i.level, i.expiry])).toEqual([
      ["Milk", "out", "expired"],
      ["Rice", "low", null],
    ]);
    const south = await person(k.org.id, "inventoryTeam", k.south.id);
    expect((await (await call(alertsRoute, south, "stock-alerts")).json()).items.map((i: { name: string }) => i.name)).toEqual(["Rice"]);
  });
});
