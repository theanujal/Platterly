import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Named staff (#136), the app's side (mobile plan, Phase 3 step 2 as replaced 2026-12-01). Real auth (bearer sessions), roles, orders, meals and the
// real pick / unpick (availability, audit). Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { GET as eventRoute } from "../staffing/events/[id]/route";
import { GET as peopleRoute } from "../staffing/events/[id]/people/route";
import { POST as pickRoute } from "../staffing/events/[id]/assignments/route";
import { DELETE as unpickRoute } from "../staffing/assignments/[id]/route";
import { GET as mineRoute } from "../staffing/mine/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.staffAssignment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/** Two locations; at North two lunch orders (N-1, N-2) and a dinner order (N-3) in two days, a past order (N-0), and two saved staff. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Staffing", slug: `mobs-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobs-test-${crypto.randomUUID()}`, name: "Mobile Staffing Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Asha Rao", phone: "+919800000666" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const today = todayStartInZone(new Date(), await getTenantTimeZone(org.id));
  const day = new Date(today.getTime() + 2 * 86_400_000);
  const at = async (orderNumber: string, mealType: "LUNCH" | "DINNER", when = day) => {
    const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: when, eventEndDate: when, status: "SENT_TO_KITCHEN", venue: "Sri Hall" } });
    await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: when, mealType } });
    return prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: orderNumber, startDate: when, endDate: when, assignedKitchenId: north!.id, venue: "Sri Hall" } });
  };
  const [n1, n2, n3, past] = [await at("N-1", "LUNCH"), await at("N-2", "LUNCH"), await at("N-3", "DINNER"), await at("N-0", "LUNCH", new Date(today.getTime() - 3 * 86_400_000))];
  await prisma.eventStaffCount.create({ data: { organizationId: org.id, eventId: n1.id, duty: "SERVING", count: 2 } });
  await prisma.event.update({ where: { id: n1.id }, data: { eventManagerName: "Meena" } });
  const ravi = await prisma.staffMember.create({ data: { organizationId: org.id, name: "Ravi", defaultDuty: "SERVING" } });
  return { org, north: north!, south: south!, n1, n2, n3, past, ravi };
}

async function person(organizationId: string, role: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobs-test-${crypto.randomUUID()}`, name: `Mobile ${role}`, email: `mobs-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  const token = (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
  return { token, member, name: user.name };
}

type Route = (request: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
const call = (route: Route, token: string, path: string, id = "", init: { method?: string; body?: unknown } = {}) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, ...(init.body !== undefined ? { "content-type": "application/json" } : {}) });
  const request = new Request(`http://catering.localhost/api/mobile/v1/${path}`, { method: init.method ?? "GET", headers: current.headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
  return route(request, { params: Promise.resolve({ id }) });
};
const pick = (token: string, eventId: string, body: unknown) => call(pickRoute, token, `staffing/events/${eventId}/assignments`, eventId, { method: "POST", body });

describe("GET /api/mobile/v1/staffing/events/:id", () => {
  it("gives the event's manager, and per duty the planned number and the picked people; can.edit follows staffing:edit", async () => {
    const k = await kitchen();
    const cook = await person(k.org.id, "kitchen");
    expect((await pick(cook.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" })).status).toBe(200);
    const body = await (await call(eventRoute, cook.token, `staffing/events/${k.n1.id}`, k.n1.id)).json();
    expect(body).toMatchObject({ id: k.n1.id, orderId: k.n1.orderId, orderNumber: "N-1", customerName: "Asha Rao", eventManager: "Meena", can: { edit: true } });
    expect(body.duties).toEqual([
      { duty: "KITCHEN", planned: 0, picks: [] },
      { duty: "SERVING", planned: 2, picks: [{ id: expect.any(String), name: "Ravi", hasLogin: false }] },
      { duty: "SETUP", planned: 0, picks: [] },
    ]);
    expect((await (await call(eventRoute, (await person(k.org.id, "salesEvents")).token, `staffing/events/${k.n1.id}`, k.n1.id)).json()).can).toEqual({ edit: false });
  });

  it("403 without staffing:view; 404 for another kitchen's event or a location held away", async () => {
    const k = await kitchen();
    const other = await kitchen();
    expect((await call(eventRoute, (await person(k.org.id, "accounts")).token, `staffing/events/${k.n1.id}`, k.n1.id)).status).toBe(403);
    expect((await call(eventRoute, (await person(k.org.id, "owner")).token, `staffing/events/${other.n1.id}`, other.n1.id)).status).toBe(404);
    expect((await call(eventRoute, (await person(k.org.id, "kitchen", k.south.id)).token, `staffing/events/${k.n1.id}`, k.n1.id)).status).toBe(404);
  });
});

describe("GET /api/mobile/v1/staffing/events/:id/people", () => {
  it("lists who can be picked, free or booked by date and meal; staffing:edit only", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    const forLunch = (await (await call(peopleRoute, owner.token, `staffing/events/${k.n2.id}/people`, k.n2.id)).json()).people;
    expect(forLunch.find((p: { name: string }) => p.name === "Ravi")).toMatchObject({ key: `staff:${k.ravi.id}`, defaultDuty: "SERVING", bookings: [{ label: "N-1", meals: [{ mealType: "LUNCH" }] }] });
    expect(forLunch.find((p: { name: string }) => p.name === owner.name)).toMatchObject({ memberId: owner.member.id, bookings: [] });
    const forDinner = (await (await call(peopleRoute, owner.token, `staffing/events/${k.n3.id}/people`, k.n3.id)).json()).people;
    expect(forDinner.find((p: { name: string }) => p.name === "Ravi").bookings).toEqual([]);
    expect((await call(peopleRoute, (await person(k.org.id, "salesEvents")).token, `staffing/events/${k.n2.id}/people`, k.n2.id)).status).toBe(403);
  });
});

describe("POST /staffing/events/:id/assignments and DELETE /staffing/assignments/:id", () => {
  it("picks through the shared change (a clash is a warning) and removes", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    const second = await pick(owner.token, k.n2.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    expect(second.status).toBe(200);
    const { assignmentId, bookings } = await second.json();
    expect(bookings.map((b: { label: string }) => b.label)).toEqual(["N-1"]);
    expect((await call(unpickRoute, owner.token, `staffing/assignments/${assignmentId}`, assignmentId, { method: "DELETE" })).status).toBe(200);
    expect(await prisma.staffAssignment.count({ where: { eventId: k.n2.id } })).toBe(0);
  });

  it("refuses a bad duty or a duplicate (422), a role without staffing:edit (403), another kitchen or a held-away location (404)", async () => {
    const k = await kitchen();
    const other = await kitchen();
    const owner = await person(k.org.id, "owner");
    const bad = await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "DELIVERY" });
    expect(bad.status).toBe(422);
    expect((await bad.json()).error.message).toBe("Choose a duty.");
    await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    expect((await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "KITCHEN" })).status).toBe(422);
    expect((await pick((await person(k.org.id, "salesEvents")).token, k.n2.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" })).status).toBe(403);
    expect((await pick(owner.token, other.n1.id, { person: { staffMemberId: other.ravi.id }, duty: "SERVING" })).status).toBe(404);
    expect((await pick((await person(k.org.id, "kitchen", k.south.id)).token, k.n2.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" })).status).toBe(404);
    const theirs = await prisma.staffAssignment.create({ data: { organizationId: other.org.id, eventId: other.n1.id, staffMemberId: other.ravi.id, duty: "SERVING" } });
    expect((await call(unpickRoute, owner.token, `staffing/assignments/${theirs.id}`, theirs.id, { method: "DELETE" })).status).toBe(404);
  });

  // Languages L2 area 6, decision 2: the web words staffing refusals in the person's language; the app passes no translator and stays English.
  it("answers a Hindi user's refusal in English", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    await prisma.user.updateMany({ where: { name: owner.name, id: { in: userIds } }, data: { locale: "hi" } });
    await prisma.staffMember.update({ where: { id: k.ravi.id }, data: { isActive: false } });
    const refused = await pick(owner.token, k.n1.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    expect(refused.status).toBe(422);
    expect((await refused.json()).error.message).toBe("Ravi is marked inactive.");
  });
});

describe("GET /api/mobile/v1/staffing/mine", () => {
  it("lists the caller's upcoming picks with meals and duty, for any role; not past ones, not other people's", async () => {
    const k = await kitchen();
    const owner = await person(k.org.id, "owner");
    const waiter = await person(k.org.id, "staff");
    for (const event of [k.n1, k.past]) await pick(owner.token, event.id, { person: { memberId: waiter.member.id }, duty: "SERVING" });
    await pick(owner.token, k.n2.id, { person: { staffMemberId: k.ravi.id }, duty: "SERVING" });
    const res = await call(mineRoute, waiter.token, "staffing/mine");
    expect(res.status).toBe(200);
    const { events } = await res.json();
    expect(events).toEqual([
      { eventId: k.n1.id, orderId: k.n1.orderId, orderNumber: "N-1", customerName: "Asha Rao", startDate: k.n1.startDate.toISOString(), endDate: k.n1.endDate.toISOString(), meals: [{ date: k.n1.startDate.toISOString().slice(0, 10), mealType: "LUNCH" }], duty: "SERVING", venue: "Sri Hall", location: "North" },
    ]);
    expect((await (await call(mineRoute, owner.token, "staffing/mine")).json()).events).toEqual([]);
  });
});
