import { describe, it, expect, afterEach, vi } from "vitest";

// Stood in for: Next's request scope (the location check reads the active-location cookie; there is none here).
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));
import { prisma } from "@/lib/db";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { createStaffMember } from "@/modules/employees/staff-member";
import { listEventAssignments } from "@/modules/employees/assignment";
import { pickPerson, unpickPerson } from "@/modules/employees/pick";
import { ORDER_COMPLETED_MESSAGE } from "@/modules/orders/order-guard";

// Named staff (#136): the one pick / unpick the web's Staffing card and the app both call (mobile plan, decision 2).
const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.staffAssignment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.event.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

const SAT = new Date(Date.UTC(2031, 0, 4));
const is404 = (error: unknown) => String((error as { digest?: string }).digest ?? "").includes("404");

/** A kitchen with two locations (multi-location on), an order at North with its event, an owner, and a cook held to South. */
async function setup() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Pick Org", slug: `pk-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `pk-test-${crypto.randomUUID()}`, name: "Pick Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main", isDefault: true } });
  const [north, south] = await Promise.all(["North", "South"].map((name, i) => prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name, isDefault: i === 0 } })));
  const person = async (role: string, locationId?: string) => {
    const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: `P ${role}`, email: `pk-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(user.id);
    const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role, locationId, createdAt: new Date() } });
    return { user, member };
  };
  const owner = await person("owner");
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Cust", phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}` } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const order = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber: "PK-1", eventStartDate: SAT, eventEndDate: SAT, status: "SENT_TO_KITCHEN" } });
  await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: SAT, mealType: "LUNCH" } });
  const event = await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: "PK-1", startDate: SAT, endDate: SAT, assignedKitchenId: north!.id } });
  const ravi = await createStaffMember(org.id, { name: "Ravi", defaultDuty: "KITCHEN" }, owner.user.id);
  return { org, owner, person, order, event, ravi, south: south! };
}

describe("pickPerson", () => {
  it("picks a saved staff member for a duty: the assignment exists and the bookings come back", async () => {
    const { org, owner, event, ravi } = await setup();
    const result = await pickPerson(org.id, owner.user.id, event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" });
    expect(result).toEqual({ ok: true, assignmentId: expect.any(String), bookings: [] });
    expect((await listEventAssignments(org.id, event.id)).map((a) => [a.name, a.duty])).toEqual([["Ravi", "KITCHEN"]]);
  });

  it("refuses a duty outside Cooking, Serving and Setup, no person or both, and a second pick of the same person", async () => {
    const { org, owner, event, ravi } = await setup();
    const pick = (input: { person: unknown; duty: unknown }) => pickPerson(org.id, owner.user.id, event.id, input);
    expect(await pick({ person: { staffMemberId: ravi.id }, duty: "EVENT_MANAGER" })).toEqual({ ok: false, error: "Choose a duty." });
    expect(await pick({ person: { staffMemberId: ravi.id }, duty: "X" })).toEqual({ ok: false, error: "Choose a duty." });
    expect(await pick({ person: {}, duty: "KITCHEN" })).toEqual({ ok: false, error: "Choose one person." });
    expect(await pick({ person: { staffMemberId: ravi.id, memberId: owner.member.id }, duty: "KITCHEN" })).toEqual({ ok: false, error: "Choose one person." });
    expect((await pick({ person: { staffMemberId: ravi.id }, duty: "KITCHEN" })).ok).toBe(true);
    expect(await pick({ person: { staffMemberId: ravi.id }, duty: "SERVING" })).toEqual({ ok: false, error: "Ravi is already on this event." });
  });

  it("two picks of the same person at the same moment: one is saved, the other is refused as a duplicate (not a 500)", async () => {
    const { org, owner, event, ravi } = await setup();
    const results = await Promise.all([1, 2].map(() => pickPerson(org.id, owner.user.id, event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.find((r) => !r.ok)).toEqual({ ok: false, error: "Ravi is already on this event." });
  });

  it("refuses a completed order with the order-guard message", async () => {
    const { org, owner, order, event, ravi } = await setup();
    await prisma.order.update({ where: { id: order.id }, data: { status: "COMPLETED" } });
    expect(await pickPerson(org.id, owner.user.id, event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" })).toEqual({ ok: false, error: ORDER_COMPLETED_MESSAGE });
  });

  it("404 for a member held to another location, and for another business's event", async () => {
    const { org, person, event, ravi, south } = await setup();
    const other = await setup();
    const cook = await person("kitchen", south.id);
    await expect(pickPerson(org.id, cook.user.id, event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" })).rejects.toSatisfy(is404);
    await expect(pickPerson(org.id, other.owner.user.id, other.event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" })).rejects.toSatisfy(is404);
    expect(await prisma.staffAssignment.count({ where: { organizationId: { in: [org.id, other.org.id] } } })).toBe(0);
  });
});

describe("unpickPerson", () => {
  it("removes a pick; another business's or a held-away assignment is 404", async () => {
    const { org, owner, person, event, ravi, south } = await setup();
    const other = await setup();
    const picked = await pickPerson(org.id, owner.user.id, event.id, { person: { staffMemberId: ravi.id }, duty: "KITCHEN" });
    if (!picked.ok) throw new Error(picked.error);
    await expect(unpickPerson(other.org.id, other.owner.user.id, picked.assignmentId)).rejects.toSatisfy(is404);
    await expect(unpickPerson(org.id, (await person("kitchen", south.id)).user.id, picked.assignmentId)).rejects.toSatisfy(is404);
    expect(await unpickPerson(org.id, owner.user.id, picked.assignmentId)).toEqual({ ok: true });
    expect(await prisma.staffAssignment.count({ where: { organizationId: org.id } })).toBe(0);
  });

  it("a former team member's pick lists as Former team member and can be removed", async () => {
    const { org, owner, person, event } = await setup();
    const leaver = await person("kitchen");
    const picked = await pickPerson(org.id, owner.user.id, event.id, { person: { memberId: leaver.member.id }, duty: "SERVING" });
    if (!picked.ok) throw new Error(picked.error);
    await prisma.member.delete({ where: { id: leaver.member.id } });
    expect((await listEventAssignments(org.id, event.id))[0]!.name).toBe("Former team member");
    expect(await unpickPerson(org.id, owner.user.id, picked.assignmentId)).toEqual({ ok: true });
  });
});
