import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions), roles, locked menus, meal plans and the real stage change (row lock, audit, order status). Stood in for: Next's request
// scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { todayStartInZone } from "@/lib/time/timezone";
import { GET as boardRoute } from "../kitchen/route";
import { GET as sheetRoute } from "../kitchen/[id]/route";
import { POST as stageRoute } from "../kitchen/[id]/status/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

// Event dates are calendar days stored as UTC midnight; the board's window starts at the kitchen's today (India here), whatever the server's zone (#193).
const today = todayStartInZone(new Date(), "Asia/Kolkata");

/** A kitchen with two locations (multi-location on) and a locked menu at each, for today, with a lunch of one dish and one add-on. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Kitchen Board", slug: `mobk-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobk-test-${crypto.randomUUID()}`, name: "Mobile Kitchen Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  await setSetting(org.id, "kitchen.rules", { extraPercent: 10, daysBeforeEvent: 2 });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000555" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const locked = async (orderNumber: string, locationId: string) => {
    const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: today, eventEndDate: today, totalParticipants: 100, kitchenNotes: "Less spice", status: "SENT_TO_KITCHEN" } });
    const event = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: orderNumber, startDate: today, endDate: today, assignedKitchenId: locationId, guestCount: 100 } });
    const meal = await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: today, mealType: "LUNCH" } });
    await prisma.orderItem.createMany({
      data: [
        { orderId: order.id, mealPlanEntryId: meal.id, itemType: "MENU_ITEM", name: "Paneer Butter Masala", unitPrice: 0 },
        { orderId: order.id, mealPlanEntryId: meal.id, itemType: "ADD_ON", name: "Live Dosa Counter", unitPrice: 0, quantity: 1 },
      ],
    });
    return prisma.menuSelection.create({ data: { organizationId: org.id, eventId: event.id, status: "FINAL_LOCKED" } });
  };
  return { org, north: north!, south: south!, northMenu: await locked("N-1", north!.id), southMenu: await locked("S-1", south!.id) };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobk-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobk-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  return (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
}

const as = (token: string, extra: Record<string, string> = {}) => (current.headers = new Headers({ authorization: `Bearer ${token}`, ...extra }));
const board = async (token: string, extra: Record<string, string> = {}) => (as(token, extra), boardRoute(new Request("http://catering.localhost/api/mobile/v1/kitchen", { headers: current.headers }), undefined));
const sheet = async (token: string, id: string) => (as(token), sheetRoute(new Request(`http://catering.localhost/api/mobile/v1/kitchen/${id}`, { headers: current.headers }), { params: Promise.resolve({ id }) }));
const move = async (token: string, id: string, status: unknown) => {
  as(token, { "content-type": "application/json" });
  return stageRoute(new Request(`http://catering.localhost/api/mobile/v1/kitchen/${id}/status`, { method: "POST", headers: current.headers, body: JSON.stringify({ status }) }), { params: Promise.resolve({ id }) });
};

describe("GET /api/mobile/v1/kitchen (the board)", () => {
  it("lists the locked menus in the window with their stage, and what the person may do with them", async () => {
    const k = await kitchen();
    const body = await (await board(await person(k.org.id, "kitchen"))).json();
    expect(body.can).toEqual({ updateStage: true, pdf: true });
    expect(body.windowDays).toBe(2);
    expect(body.items.map((i: { orderNumber: string }) => i.orderNumber).sort()).toEqual(["N-1", "S-1"]);
    expect(body.items.find((i: { orderNumber: string }) => i.orderNumber === "N-1")).toMatchObject({ id: k.northMenu.id, stage: "PENDING", customerName: "Asha Rao", eventTypeName: "Wedding", date: today.toISOString(), guests: 100, location: "North" });
  });

  it("shows only the held location to a member held there; refuses a role without kitchen access", async () => {
    const k = await kitchen();
    const held = await (await board(await person(k.org.id, "kitchen", k.south.id), { "x-caterly-location": k.north.id })).json();
    expect(held.items.map((i: { orderNumber: string }) => i.orderNumber)).toEqual(["S-1"]);
    expect((await board(await person(k.org.id, "accounts"))).status).toBe(403);
  });
});

describe("GET /api/mobile/v1/kitchen/:id (the prep sheet)", () => {
  it("gives each meal's dishes by category with guest and cook quantities, and the kitchen notes; no customer contact", async () => {
    const k = await kitchen();
    const body = await (await sheet(await person(k.org.id, "kitchen"), k.northMenu.id)).json();
    expect(body).toMatchObject({ id: k.northMenu.id, stage: "PENDING", orderNumber: "N-1", customerName: "Asha Rao", guests: 100, extraPercent: 10, notes: ["Less spice"] });
    expect(body.meals).toEqual([
      {
        date: today.toISOString(),
        mealType: "LUNCH",
        menuName: null,
        categories: [
          // The web's order: named categories first, then Add-ons and Uncategorised (alphabetical between those two).
          { name: "Add-ons", items: [{ name: "Live Dosa Counter", guestQuantity: 1, cookQuantity: 1 }] },
          { name: "Uncategorised", items: [{ name: "Paneer Butter Masala", guestQuantity: 100, cookQuantity: 110 }] },
        ],
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("+919800000555");
  });

  it("404 for another kitchen's menu or a location the person is held away from", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const cook = await person(k.org.id, "kitchen");
    expect((await sheet(cook, other.northMenu.id)).status).toBe(404);
    expect((await sheet(await person(k.org.id, "kitchen", k.south.id), k.northMenu.id)).status).toBe(404);
  });
});

describe("POST /api/mobile/v1/kitchen/:id/status (the stage buttons)", () => {
  it("moves the stage through the same change as the web (the order follows), and answers the new stage", async () => {
    const k = await kitchen();
    const cook = await person(k.org.id, "kitchen");
    const res = await move(cook, k.northMenu.id, "IN_PREPARATION");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stage: "IN_PREPARATION" });
    expect((await prisma.menuSelection.findUniqueOrThrow({ where: { id: k.northMenu.id } })).kitchenProductionStatus).toBe("IN_PREPARATION");
    await move(cook, k.northMenu.id, "DELIVERED");
    const order = await prisma.order.findFirstOrThrow({ where: { events: { some: { menuSelection: { id: k.northMenu.id } } } } });
    expect(order.status).toBe("COMPLETED");
  });

  it("refuses an unknown stage (422), a menu that is no longer locked (409), a role without updateStatus (403) and a location held away (404)", async () => {
    const k = await kitchen();
    const cook = await person(k.org.id, "kitchen");
    expect((await move(cook, k.northMenu.id, "BURNT")).status).toBe(422);
    await prisma.menuSelection.update({ where: { id: k.southMenu.id }, data: { status: "CUSTOMER_APPROVED" } });
    const unlocked = await move(cook, k.southMenu.id, "READY");
    expect(unlocked.status).toBe(409);
    expect(await unlocked.json()).toMatchObject({ error: { code: "stage_locked", message: "This menu selection's kitchen stage can no longer be changed." } });
    expect((await move(await person(k.org.id, "accounts"), k.northMenu.id, "READY")).status).toBe(403);
    expect((await move(await person(k.org.id, "kitchen", k.south.id), k.northMenu.id, "READY")).status).toBe(404);
    expect((await prisma.menuSelection.findUniqueOrThrow({ where: { id: k.northMenu.id } })).kitchenProductionStatus).toBe("PENDING");
  });
});
