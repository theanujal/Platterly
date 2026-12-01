import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import { createStaffMember, setStaffMemberActive } from "@/modules/employees/staff-member";
import { assignStaff } from "@/modules/employees/assignment";
import { bookingsOf, listPickablePeople } from "@/modules/employees/availability";
import type { MealType, OrderStatus } from "@/generated/prisma/enums";

// Named staff (#136): who is booked where, by order date and meal (Sharath, 2026-12-01: "by day and meal, just warn don't block").
const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.staffAssignment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.event.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

// Calendar days at UTC midnight, as Caterly stores event and meal dates.
const SAT = new Date(Date.UTC(2031, 0, 4));
const SUN = new Date(Date.UTC(2031, 0, 5));
const iso = (d: Date) => d.toISOString().slice(0, 10);

async function setup() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Avail Org", slug: `av-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date() } });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `av-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: actor.id, role: "owner", createdAt: new Date() } });
  const customer = await prisma.customer.create({ data: { organizationId: org.id, name: "Cust", phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}` } });
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  /** An order with its one event and the given meals. */
  const order = async (orderNumber: string, meals: [Date, MealType][], status: OrderStatus = "SENT_TO_KITCHEN") => {
    const dates = meals.map(([d]) => d.getTime());
    const start = new Date(Math.min(...dates));
    const end = new Date(Math.max(...dates));
    const o = await prisma.order.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderNumber, eventStartDate: start, eventEndDate: end, status } });
    await prisma.mealPlanEntry.createMany({ data: meals.map(([date, mealType]) => ({ orderId: o.id, date, mealType })) });
    return prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, orderId: o.id, name: orderNumber, startDate: start, endDate: end } });
  };
  const bare = (start: Date, end: Date) => prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, name: "Old", startDate: start, endDate: end } });
  const ravi = await createStaffMember(org.id, { name: "Ravi", defaultDuty: "SERVING" }, actor.id);
  return { org, actor, order, bare, ravi };
}

describe("bookingsOf: booked by date and meal", () => {
  it("booked only when another order shares a date and meal", async () => {
    const { org, actor, order, ravi } = await setup();
    const a = await order("A-1", [[SAT, "LUNCH"], [SAT, "DINNER"]]);
    const b = await order("B-1", [[SAT, "DINNER"]]);
    const c = await order("C-1", [[SAT, "BREAKFAST"]]);
    await assignStaff(org.id, a.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    const forB = await bookingsOf(org.id, b.id, [{ staffMemberId: ravi.id }]);
    expect(forB.get(`staff:${ravi.id}`)).toEqual([{ eventId: a.id, orderId: a.orderId, label: "A-1", meals: [{ date: iso(SAT), mealType: "DINNER" }] }]);
    expect((await bookingsOf(org.id, c.id, [{ staffMemberId: ravi.id }])).get(`staff:${ravi.id}`)).toEqual([]);
  });

  it("a cancelled order does not book anyone; a completed one does", async () => {
    const { org, actor, order, ravi } = await setup();
    const cancelled = await order("X-1", [[SUN, "LUNCH"]], "CANCELLED");
    const completed = await order("Y-1", [[SAT, "LUNCH"]], "COMPLETED");
    const target = await order("Z-1", [[SAT, "LUNCH"], [SUN, "LUNCH"]]);
    await prisma.staffAssignment.createMany({ data: [cancelled, completed].map((e) => ({ organizationId: org.id, eventId: e.id, staffMemberId: ravi.id, duty: "SERVING" as const, createdByUserId: actor.id })) });
    const found = (await bookingsOf(org.id, target.id, [{ staffMemberId: ravi.id }])).get(`staff:${ravi.id}`)!;
    expect(found.map((b) => b.label)).toEqual(["Y-1"]);
  });

  it("events with no order fall back to date overlap", async () => {
    const { org, actor, bare, ravi } = await setup();
    const first = await bare(SAT, SUN);
    const second = await bare(SUN, SUN);
    await assignStaff(org.id, first.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    expect((await bookingsOf(org.id, second.id, [{ staffMemberId: ravi.id }])).get(`staff:${ravi.id}`)).toEqual([{ eventId: first.id, orderId: null, label: "Old", meals: [] }]);
  });

  it("compares whole days: events stored with a time of day still meet on the same date", async () => {
    const { org, actor, bare, ravi } = await setup();
    const morning = await bare(new Date(Date.UTC(2031, 0, 4, 3, 30)), new Date(Date.UTC(2031, 0, 4, 3, 30)));
    const evening = await bare(new Date(Date.UTC(2031, 0, 4, 14, 0)), new Date(Date.UTC(2031, 0, 4, 14, 0)));
    await assignStaff(org.id, morning.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    expect((await bookingsOf(org.id, evening.id, [{ staffMemberId: ravi.id }])).get(`staff:${ravi.id}`)!.map((b) => b.eventId)).toEqual([morning.id]);
  });

  it("assignStaff warns with the same rule: a different meal the same day is no clash", async () => {
    const { org, actor, order, ravi } = await setup();
    const lunch = await order("L-1", [[SAT, "LUNCH"]]);
    const dinner = await order("D-1", [[SAT, "DINNER"]]);
    const lunch2 = await order("L-2", [[SAT, "LUNCH"]]);
    await assignStaff(org.id, lunch.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    expect((await assignStaff(org.id, dinner.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id)).conflicts).toEqual([]);
    expect((await assignStaff(org.id, lunch2.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id)).conflicts.map((c) => c.label)).toEqual(["L-1"]);
  });
});

describe("listPickablePeople", () => {
  it("leaves out people already on the event, inactive staff and disabled members; members carry defaultDuty null", async () => {
    const { org, actor, order, ravi } = await setup();
    const a = await order("A-1", [[SAT, "LUNCH"]]);
    const b = await order("B-1", [[SAT, "LUNCH"]]);
    const sita = await createStaffMember(org.id, { name: "Sita", defaultDuty: "KITCHEN", phone: "+919800001111" }, actor.id);
    const gone = await createStaffMember(org.id, { name: "Gone", defaultDuty: "KITCHEN" }, actor.id);
    await setStaffMemberActive(org.id, gone.id, false, actor.id);
    const cookUser = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Cook", firstName: "Anoop", lastName: "K", email: `av-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    const offUser = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Off", email: `av-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(cookUser.id, offUser.id);
    const cook = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: cookUser.id, role: "kitchen", createdAt: new Date() } });
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: offUser.id, role: "kitchen", createdAt: new Date(), disabledAt: new Date() } });
    await assignStaff(org.id, a.id, { staffMemberId: ravi.id, duty: "SERVING" }, actor.id);
    await assignStaff(org.id, b.id, { staffMemberId: sita.id, duty: "KITCHEN" }, actor.id);

    const people = await listPickablePeople(org.id, b.id);
    const names = people.map((p) => p.name);
    expect(names).not.toContain("Sita");
    expect(names).not.toContain("Gone");
    expect(names).not.toContain("Off");
    expect(names).toEqual([...names].sort((x, y) => x.localeCompare(y)));
    // No phone numbers: the pick list goes to the kitchen role too, and team members' own phones are not theirs to see (final review).
    for (const p of people) expect(p).not.toHaveProperty("phone");
    expect(people.find((p) => p.name === "Ravi")).toMatchObject({ key: `staff:${ravi.id}`, staffMemberId: ravi.id, memberId: null, defaultDuty: "SERVING", bookings: [{ label: "A-1" }] });
    expect(people.find((p) => p.name === "Anoop K")).toMatchObject({ key: `member:${cook.id}`, staffMemberId: null, memberId: cook.id, defaultDuty: null, bookings: [] });
  });
});
