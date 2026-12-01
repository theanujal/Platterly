import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Mobile plan, Phase 2 step 6: every v1 route, for every built-in role, answers as that role's grants say: allowed or 403, price, payment and
// contact fields only with their key, and a member held to one location gets 404 on another location's records. The expected answer is read
// from the grants in force (`roleAllows`, `sensitiveKeysFor`), so a business's own role edits are followed too; the first test pins today's
// built-in grants for the app's routes, so a change to them shows up here. The sign-in routes (auth/*) come before any role: auth.test.ts.
// Real auth (bearer sessions), roles, orders, locked menus, invoices and the web PDF routes. Stood in for: Next's request scope.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { defaultGrants, resetRoleGrants, roleAllows, saveRoleGrants, sensitiveKeysFor } from "@/modules/roles/role-grants";
import { orderPageMode } from "@/modules/menu-approvals/page-access";
import { GET as meRoute } from "../me/route";
import { GET as dashboardRoute } from "../dashboard/route";
import { GET as notificationsRoute } from "../notifications/route";
import { POST as readRoute } from "../notifications/read/route";
import { POST as addPushToken, DELETE as removePushToken } from "../push-tokens/route";
import { GET as ordersRoute } from "../orders/route";
import { GET as orderRoute } from "../orders/[id]/route";
import { GET as boardRoute } from "../kitchen/route";
import { GET as sheetRoute } from "../kitchen/[id]/route";
import { POST as stageRoute } from "../kitchen/[id]/status/route";
import { GET as sheetPdfRoute } from "../kitchen/[id]/pdf/route";
import { GET as invoicePdfRoute } from "../invoices/[id]/pdf/route";
import { POST as recordRoute } from "../orders/[id]/payments/route";
import { POST as linkRoute } from "../orders/[id]/payment-link/route";
import { POST as confirmRoute } from "../payments/[id]/confirm/route";
import { POST as rejectRoute } from "../payments/[id]/reject/route";
import { GET as overdueRoute } from "../overdue-payments/route";
import { GET as staffingEventRoute } from "../staffing/events/[id]/route";
import { GET as staffingPeopleRoute } from "../staffing/events/[id]/people/route";
import { POST as staffingPickRoute } from "../staffing/events/[id]/assignments/route";
import { DELETE as staffingUnpickRoute } from "../staffing/assignments/[id]/route";
import { GET as staffingMineRoute } from "../staffing/mine/route";
import { GET as teamRoute } from "../team/route";
import { GET as purchasingRoute } from "../purchasing/route";
import { GET as purchaseFormRoute } from "../purchasing/form/route";
import { GET as purchaseOrderRoute } from "../purchasing/[id]/route";
import { GET as supplierRoute } from "../suppliers/[id]/route";
import { GET as stockAlertsRoute } from "../stock-alerts/route";
import { GET as profitabilityRoute } from "../finance/profitability/route";
import { GET as expensesRoute } from "../finance/expenses/route";
import { GET as orderExpensesRoute } from "../orders/[id]/expenses/route";
import { GET as reportsRoute } from "../reports/route";
import { GET as reportTabRoute } from "../reports/[tab]/route";
import { allowedReportTabs } from "@/modules/reports/tabs";

const ROLES = ["owner", "manager", "staff", "kitchen", "inventoryTeam", "accounts", "salesEvents"] as const;

const userIds: string[] = [];
let k: Awaited<ReturnType<typeof kitchen>>;
beforeAll(async () => {
  k = await kitchen();
});
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: k.org.id } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: k.org.id } });
  await prisma.organization.deleteMany({ where: { id: k.org.id } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: k.planId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

/** Two locations (multi-location on), and at each one order for today: ₹5,000 with ₹1,000 paid, its locked menu (a lunch of one dish) and an invoice. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Role Matrix", slug: `mobr-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobr-test-${crypto.randomUUID()}`, name: "Mobile Role Matrix Multi", multiLocation: true } });
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000888", email: "asha@example.test" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const today = todayStartInZone(new Date(), await getTenantTimeZone(org.id));
  const at = async (orderNumber: string, locationId: string) => {
    const order = await prisma.order.create({
      data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: today, eventEndDate: today, total: 5000, advance: 1000, balance: 4000, paymentStatus: "PARTIALLY_PAID", status: "SENT_TO_KITCHEN", adultCount: 100, totalParticipants: 100, venue: "Sri Hall", eventAddress: "12 MG Road" },
    });
    const event = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: orderNumber, startDate: today, endDate: today, assignedKitchenId: locationId, guestCount: 100 } });
    const meal = await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: today, mealType: "LUNCH" } });
    await prisma.orderItem.create({ data: { orderId: order.id, mealPlanEntryId: meal.id, itemType: "MENU_ITEM", name: "Veg Biryani", unitPrice: 0 } });
    const menu = await prisma.menuSelection.create({ data: { organizationId: org.id, eventId: event.id, status: "FINAL_LOCKED" } });
    const invoice = await prisma.invoice.create({ data: { organizationId: org.id, orderId: order.id, number: `INV-${orderNumber}`, status: "SENT", customerName: "Asha Rao", businessName: "Mobile Role Matrix", total: 5000 } });
    return { order, menu, invoice, event };
  };
  return { org, planId: plan.id, northLocation: north!, south: south!, north: await at("N-1", north!.id), southRecords: await at("S-1", south!.id) };
}

async function person(role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobr-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobr-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: k.org.id, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: k.org.id, userAgent: "caterly-mobile" })).token;
}

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, id = "", init: { method?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}), ...init.headers });
  const request = new Request(`http://catering.localhost/api/mobile/v1/${path}`, { method: init.method ?? "GET", headers: current.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  return route(request, { params: Promise.resolve({ id }) });
};

/** What the role may do in this business, read from the grants in force: the expected answer of every route. */
async function grantsOf(role: string) {
  const allows = (wanted: Record<string, string[]>) => roleAllows(k.org.id, role, wanted);
  const [orders, editOrders, approveMenus, kitchenView, updateStage, sheetPdf, inventory, invoices, viewPayments, createPayments, managePayments, staffingView, staffingEdit, team, createStock, editStock, expenses, reports, tenantView, keys] = await Promise.all([
    allows({ orders: ["view"] }),
    allows({ orders: ["edit"] }),
    allows({ menus: ["approve"] }),
    allows({ kitchen: ["view"] }),
    allows({ kitchen: ["updateStatus"] }),
    allows({ kitchen: ["viewPdf"] }),
    allows({ inventory: ["view"] }),
    allows({ invoices: ["view"] }),
    allows({ payments: ["view"] }),
    allows({ payments: ["create"] }),
    allows({ payments: ["manage"] }),
    allows({ staffing: ["view"] }),
    allows({ staffing: ["edit"] }),
    allows({ users: ["view"] }),
    allows({ inventory: ["create"] }),
    allows({ inventory: ["edit"] }),
    allows({ expenses: ["view"] }),
    allows({ reports: ["view"] }),
    allows({ tenant: ["view"] }),
    sensitiveKeysFor(k.org.id, role),
  ]);
  const page = orderPageMode({ editOrders, approveMenus, viewOrders: orders });
  // Phase 3 step 1: the app's payment routes also need the paymentDetails key (mobile plan, decision 7).
  const money = (allowed: boolean) => allowed && keys.paymentDetails;
  return {
    orders,
    page,
    kitchen: kitchenView,
    updateStage,
    sheetPdf,
    inventory,
    invoicePdf: invoices && keys.commercialDocuments,
    orderPrices: keys.orderPrices,
    paymentDetails: keys.paymentDetails,
    paymentsPanel: page === "edit" && keys.paymentDetails,
    overdue: money(viewPayments),
    recordPayment: money(createPayments),
    managePayment: money(managePayments),
    staffingView,
    staffingEdit,
    team,
    orderForm: createStock || editStock,
    supplierCosts: inventory && keys.supplierCosts,
    // Phase 3 step 5: finance and reports, as the web pages decide.
    expenses,
    reports,
    profitability: expenses && keys.profitability,
    orderExpenses: page === "edit" && expenses,
    reportTabs: reports ? allowedReportTabs({ inventory, expenses, financialReports: keys.financialReports, supplierCosts: keys.supplierCosts }) : [],
    recentVisitors: tenantView,
  };
}

/** The tab route's param is `tab`; the shared `call` passes `id`. */
const reportTab: Route = (request, context) => reportTabRoute(request, { params: context.params.then((p) => ({ tab: p.id })) });
const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const numbers = (rows: { orderNumber: string }[]) => rows.map((r) => r.orderNumber).sort();

/** Every route, signed in as `role` with no location hold: status, the fields the keys guard, and the customer's contact. */
async function checkEveryRoute(role: string) {
  const can = await grantsOf(role);
  const token = await person(role);

  const me = await call(meRoute, token, "me");
  expect(me.status).toBe(200);
  expect((await me.json()).can).toEqual({ orders: can.orders, kitchen: can.kitchen, staffing: can.staffingView, team: can.team, stock: can.inventory, finance: can.expenses, reports: can.reports });

  const dashboard = await (await call(dashboardRoute, token, "dashboard")).json();
  const sections = [...(can.orders ? ["orders", "today"] : []), ...(can.orders && can.paymentDetails ? ["money"] : []), ...(can.orders || can.kitchen ? ["kitchenWorkload"] : []), ...(can.inventory ? ["inventory"] : [])];
  expect(Object.keys(dashboard).sort()).toEqual(sections.sort());
  for (const row of dashboard.today?.rows ?? []) {
    expect(has(row, "total")).toBe(can.orderPrices);
    expect(has(row, "paymentStatus")).toBe(can.paymentDetails);
  }
  if (can.orders) expect(dashboard.today.count).toBe(2);

  // Alerts and push tokens are the person's own: every role.
  expect((await call(notificationsRoute, token, "notifications")).status).toBe(200);
  expect((await call(readRoute, token, "notifications/read", "", { method: "POST", body: {} })).status).toBe(200);
  const pushToken = { token: `ExponentPushToken[${crypto.randomUUID()}]`, platform: "android" };
  expect((await call(addPushToken, token, "push-tokens", "", { method: "POST", body: pushToken })).status).toBe(200);
  expect((await call(removePushToken, token, "push-tokens", "", { method: "DELETE", body: pushToken })).status).toBe(200);

  const list = await call(ordersRoute, token, "orders");
  expect(list.status).toBe(can.orders ? 200 : 403);
  if (can.orders) {
    const { orders } = await list.json();
    expect(numbers(orders)).toEqual(["N-1", "S-1"]);
    for (const row of orders) {
      expect(has(row, "total")).toBe(can.orderPrices);
      expect(has(row, "paymentStatus")).toBe(can.paymentDetails);
      expect(row).not.toHaveProperty("customerPhone");
    }
  }

  const { order, menu, invoice } = k.north;
  const detail = await call(orderRoute, token, `orders/${order.id}`, order.id);
  expect(detail.status).toBe(can.page === "none" ? 403 : 200);
  if (can.page !== "none") {
    const body = await detail.json();
    expect(Object.keys(body.customer).sort()).toEqual(can.page === "edit" ? ["email", "name", "phone"] : ["name"]);
    expect(has(body, "eventAddress")).toBe(can.page === "edit");
    expect(has(body, "money")).toBe(can.orderPrices || can.paymentDetails);
    expect(has(body.money ?? {}, "total")).toBe(can.orderPrices);
    for (const key of ["advance", "balance", "paymentStatus"]) expect(has(body.money ?? {}, key)).toBe(can.paymentDetails);
    expect(body.invoice).toEqual(can.invoicePdf ? { id: invoice.id, number: "INV-N-1" } : undefined);
    expect(has(body, "payments")).toBe(can.paymentsPanel);
    expect(body.eventId).toBe(k.north.event.id);
  }

  // Payments: the bodies are refused after the role checks (422), or the payment doesn't exist (404), so nothing is written.
  const refusedOr403 = (allowed: boolean, ok: number) => (allowed ? ok : 403);
  expect((await call(overdueRoute, token, "overdue-payments")).status).toBe(refusedOr403(can.overdue, 200));
  expect((await call(recordRoute, token, `orders/${order.id}/payments`, order.id, { method: "POST", body: { amount: 1, type: "GIFT", method: "CASH" } })).status).toBe(refusedOr403(can.recordPayment, 422));
  expect((await call(linkRoute, token, `orders/${order.id}/payment-link`, order.id, { method: "POST", body: { kind: "TIP" } })).status).toBe(refusedOr403(can.recordPayment, 422));
  expect((await call(confirmRoute, token, "payments/none/confirm", "none", { method: "POST", body: {} })).status).toBe(refusedOr403(can.managePayment, 404));
  expect((await call(rejectRoute, token, "payments/none/reject", "none", { method: "POST", body: {} })).status).toBe(refusedOr403(can.managePayment, 404));

  const board = await call(boardRoute, token, "kitchen");
  expect(board.status).toBe(can.kitchen ? 200 : 403);
  if (can.kitchen) {
    const body = await board.json();
    expect(body.can).toEqual({ updateStage: can.updateStage, pdf: can.sheetPdf });
    expect(numbers(body.items)).toEqual(["N-1", "S-1"]);
  }

  const sheet = await call(sheetRoute, token, `kitchen/${menu.id}`, menu.id);
  expect(sheet.status).toBe(can.kitchen ? 200 : 403);
  if (can.kitchen) {
    const body = await sheet.json();
    expect(body.can).toEqual({ updateStage: can.updateStage, pdf: can.sheetPdf });
    expect(body.eventId).toBe(k.north.event.id);
  }

  // Named staff (#136): seeing needs staffing:view, picking staffing:edit; "My events" is everyone's own. Bodies are refused (422) or the pick does not exist (404), so nothing is written.
  const ev = k.north.event.id;
  expect((await call(staffingEventRoute, token, `staffing/events/${ev}`, ev)).status).toBe(can.staffingView ? 200 : 403);
  expect((await call(staffingPeopleRoute, token, `staffing/events/${ev}/people`, ev)).status).toBe(can.staffingEdit ? 200 : 403);
  expect((await call(staffingPickRoute, token, `staffing/events/${ev}/assignments`, ev, { method: "POST", body: { person: {}, duty: "SERVING" } })).status).toBe(can.staffingEdit ? 422 : 403);
  expect((await call(staffingUnpickRoute, token, "staffing/assignments/none", "none", { method: "DELETE" })).status).toBe(can.staffingEdit ? 404 : 403);
  expect((await call(staffingMineRoute, token, "staffing/mine")).status).toBe(200);
  expect((await call(teamRoute, token, "team")).status).toBe(can.team ? 200 : 403);
  // Purchasing (Phase 3 step 4): the order itself and its writes are covered in purchasing.test.ts; here who is let in.
  expect((await call(purchasingRoute, token, "purchasing")).status).toBe(can.inventory ? 200 : 403);
  expect((await call(stockAlertsRoute, token, "stock-alerts")).status).toBe(can.inventory ? 200 : 403);
  expect((await call(purchaseFormRoute, token, "purchasing/form")).status).toBe(can.orderForm ? 200 : 403);
  expect((await call(purchaseOrderRoute, token, "purchasing/none", "none")).status).toBe(can.inventory ? 404 : 403);
  expect((await call(supplierRoute, token, "suppliers/none", "none")).status).toBe(can.supplierCosts ? 404 : 403);
  // Finance and reports (Phase 3 step 5): the figures themselves are covered in finance.test.ts and reports.test.ts; here who is let in.
  expect((await call(profitabilityRoute, token, "finance/profitability")).status).toBe(can.profitability ? 200 : 403);
  expect((await call(expensesRoute, token, "finance/expenses")).status).toBe(can.expenses ? 200 : 403);
  expect((await call(orderExpensesRoute, token, `orders/${order.id}/expenses`, order.id)).status).toBe(can.orderExpenses ? 200 : 403);
  const reportList = await call(reportsRoute, token, "reports");
  expect(reportList.status).toBe(can.reports ? 200 : 403);
  if (can.reports) expect((await reportList.json()).tabs).toEqual(can.reportTabs);
  for (const tab of ["sales", "events", "menu", "inventory", "finance", "storefront"]) {
    const res = await call(reportTab, token, `reports/${tab}`, tab);
    expect([tab, res.status]).toEqual([tab, can.reportTabs.includes(tab) ? 200 : 403]);
    if (tab === "storefront" && res.status === 200) expect((await res.json()).data.recent === null).toBe(!can.recentVisitors);
  }

  // The same stage picked again writes nothing, so every role can try it on the shared menu.
  expect((await call(stageRoute, token, `kitchen/${menu.id}/status`, menu.id, { method: "POST", body: { status: "IN_PREPARATION" } })).status).toBe(can.updateStage ? 200 : 403);
  expect((await call(sheetPdfRoute, token, `kitchen/${menu.id}/pdf`, menu.id)).status).toBe(can.sheetPdf ? 200 : 403);
  expect((await call(invoicePdfRoute, token, `invoices/${invoice.id}/pdf`, invoice.id)).status).toBe(can.invoicePdf ? 200 : 403);
}

describe("mobile v1 role matrix", () => {
  it("pins the built-in grants the app's routes follow", async () => {
    const summary = async (role: string) => {
      const can = await grantsOf(role);
      return Object.entries(can).flatMap(([key, value]) => (key === "page" ? [`page:${value}`] : value === true ? [key] : []));
    };
    const table = Object.fromEntries(await Promise.all(ROLES.map(async (role) => [role, await summary(role)])));
    expect(table).toEqual({
      owner: ["orders", "page:edit", "kitchen", "updateStage", "sheetPdf", "inventory", "invoicePdf", "orderPrices", "paymentDetails", "paymentsPanel", "overdue", "recordPayment", "managePayment", "staffingView", "staffingEdit", "team", "orderForm", "supplierCosts", "expenses", "reports", "profitability", "orderExpenses", "recentVisitors"],
      manager: ["orders", "page:edit", "kitchen", "updateStage", "sheetPdf", "inventory", "staffingView", "staffingEdit", "team", "orderForm", "expenses", "reports", "orderExpenses", "recentVisitors"],
      staff: ["orders", "page:approval-only"],
      kitchen: ["page:none", "kitchen", "updateStage", "sheetPdf", "staffingView", "staffingEdit"],
      inventoryTeam: ["page:none", "inventory", "orderForm", "supplierCosts", "reports"],
      accounts: ["orders", "page:approval-only", "invoicePdf", "orderPrices", "paymentDetails", "overdue", "recordPayment", "managePayment", "expenses", "reports"],
      salesEvents: ["orders", "page:edit", "staffingView", "reports"],
    });
  });

  it.each(ROLES)("%s: every route answers as the role's grants say", async (role) => {
    await checkEveryRoute(role);
  });

  it.each(ROLES.filter((r) => r !== "owner"))("%s held to the South location: North's records are 404, lists show South only", async (role) => {
    const can = await grantsOf(role);
    const token = await person(role, k.south.id);
    const { north, southRecords } = k;
    if (can.orders) {
      // Asking for North by header changes nothing for someone held to South.
      expect(numbers((await (await call(ordersRoute, token, "orders", "", { headers: { "x-caterly-location": k.northLocation.id } })).json()).orders)).toEqual(["S-1"]);
      expect((await (await call(dashboardRoute, token, "dashboard")).json()).today.count).toBe(1);
    }
    const blocked = (allowed: boolean) => (allowed ? 404 : 403);
    expect((await call(orderRoute, token, `orders/${north.order.id}`, north.order.id)).status).toBe(blocked(can.page !== "none"));
    expect((await call(orderRoute, token, `orders/${southRecords.order.id}`, southRecords.order.id)).status).toBe(can.page !== "none" ? 200 : 403);

    if (can.kitchen) expect(numbers((await (await call(boardRoute, token, "kitchen")).json()).items)).toEqual(["S-1"]);
    expect((await call(sheetRoute, token, `kitchen/${north.menu.id}`, north.menu.id)).status).toBe(blocked(can.kitchen));
    expect((await call(sheetRoute, token, `kitchen/${southRecords.menu.id}`, southRecords.menu.id)).status).toBe(can.kitchen ? 200 : 403);
    expect((await call(stageRoute, token, `kitchen/${north.menu.id}/status`, north.menu.id, { method: "POST", body: { status: "READY" } })).status).toBe(blocked(can.updateStage));
    expect((await call(sheetPdfRoute, token, `kitchen/${north.menu.id}/pdf`, north.menu.id)).status).toBe(blocked(can.sheetPdf));
    expect((await call(invoicePdfRoute, token, `invoices/${north.invoice.id}/pdf`, north.invoice.id)).status).toBe(blocked(can.invoicePdf));
    expect((await call(invoicePdfRoute, token, `invoices/${southRecords.invoice.id}/pdf`, southRecords.invoice.id)).status).toBe(can.invoicePdf ? 200 : 403);
    expect((await call(recordRoute, token, `orders/${north.order.id}/payments`, north.order.id, { method: "POST", body: { amount: 1, type: "GIFT", method: "CASH" } })).status).toBe(blocked(can.recordPayment));
    expect((await call(linkRoute, token, `orders/${north.order.id}/payment-link`, north.order.id, { method: "POST", body: { kind: "TIP" } })).status).toBe(blocked(can.recordPayment));
    expect((await call(staffingEventRoute, token, `staffing/events/${north.event.id}`, north.event.id)).status).toBe(blocked(can.staffingView));
    expect((await call(staffingPickRoute, token, `staffing/events/${north.event.id}/assignments`, north.event.id, { method: "POST", body: { person: {}, duty: "SERVING" } })).status).toBe(blocked(can.staffingEdit));
  });

  it("follows the business's own role edits: a kitchen role given orders and order prices", async () => {
    await saveRoleGrants(k.org.id, "kitchen", { ...defaultGrants("kitchen"), orders: ["view"], sensitive: ["orderPrices"] });
    try {
      const can = await grantsOf("kitchen");
      expect([can.orders, can.orderPrices, can.paymentDetails]).toEqual([true, true, false]);
      await checkEveryRoute("kitchen");
    } finally {
      await resetRoleGrants(k.org.id, "kitchen");
    }
  });
});
