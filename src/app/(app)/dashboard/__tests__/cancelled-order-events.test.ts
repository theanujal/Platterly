import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getDashboardSnapshot } from "@/app/(app)/dashboard/_data";
import { todayStartInZone } from "@/lib/time/timezone";

/** An event follows its order: once the order is cancelled, the Dashboard's Upcoming Events and event types leave it out. */
const orgId = crypto.randomUUID();
const tomorrow = new Date(todayStartInZone(new Date()).getTime() + 86_400_000);
const range = { from: tomorrow.toISOString().slice(0, 10), to: tomorrow.toISOString().slice(0, 10) };
let orderId: string;

beforeAll(async () => {
  await prisma.organization.create({ data: { id: orgId, name: "Cancelled Events Test", slug: `cancel-ev-${orgId.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  const customer = await prisma.customer.create({ data: { organizationId: orgId, name: "Asha", phone: "+919900000004" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: orgId, name: "Wedding" } });
  const order = await prisma.order.create({
    data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, orderNumber: "CEV-0001", eventStartDate: tomorrow, eventEndDate: tomorrow, subtotal: 1000, total: 1000, balance: 1000, status: "PENDING_REVIEW" },
  });
  orderId = order.id;
  await prisma.event.create({ data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, orderId, name: "Asha's Event", startDate: tomorrow, endDate: tomorrow } });
  // An event made on its own keeps following its own status.
  await prisma.event.create({ data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, name: "Own event", startDate: tomorrow, endDate: tomorrow } });
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { organizationId: orgId } });
  await prisma.order.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.delete({ where: { id: orgId } });
});

describe("a cancelled order's event on the Dashboard", () => {
  it("counts while the order is open and drops out once it is cancelled", async () => {
    const open = await getDashboardSnapshot(orgId, null, range);
    expect(open.upcomingEventsCount).toBe(2);
    expect(open.eventTotal).toBe(2);

    await prisma.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });
    const cancelled = await getDashboardSnapshot(orgId, null, range);
    expect(cancelled.upcomingEventsCount).toBe(1);
    expect(cancelled.eventTotal).toBe(1);
  });
});
