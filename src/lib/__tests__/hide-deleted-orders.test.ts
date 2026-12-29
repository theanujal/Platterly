import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prisma, prismaWithDeleted } from "@/lib/db";
import { HIDDEN_WITH_ORDER, NOT_ON_A_DELETED_ORDER } from "@/lib/hide-deleted-orders";

const orgId = crypto.randomUUID();
const day = new Date("2027-03-10T00:00:00Z");
let live: string;
let deleted: string;

/** An order with one row in every table that hangs off it. */
async function makeOrder(customerId: string, eventTypeId: string, inventoryId: string, deletedAt: Date | null) {
  const order = await prismaWithDeleted.order.create({ data: { organizationId: orgId, customerId, eventTypeId, eventStartDate: day, eventEndDate: day, deletedAt } });
  const orderId = order.id;
  await prismaWithDeleted.mealPlanEntry.create({ data: { orderId, date: day, mealType: "LUNCH" } });
  await prismaWithDeleted.orderItem.create({ data: { orderId, itemType: "MENU_ITEM", name: "Dal", unitPrice: 10 } });
  await prismaWithDeleted.orderEventVenue.create({ data: { orderId, date: day, mealType: "LUNCH", venueType: "HOME", venue: "Home", eventAddress: "1 Road", venueContactName: "A", venueContactPhone: "9" } });
  await prismaWithDeleted.statusChange.create({ data: { organizationId: orgId, orderId, subject: "ORDER", toStatus: "PENDING_REVIEW", source: "AUTOMATIC" } });
  await prismaWithDeleted.paymentLink.create({ data: { organizationId: orgId, orderId, type: "ADVANCE", amount: 10 } });
  await prismaWithDeleted.expense.create({ data: { organizationId: orgId, orderId, category: "MISC", amount: 10, spentAt: day } });
  const event = await prismaWithDeleted.event.create({ data: { organizationId: orgId, customerId, eventTypeId, orderId, name: "E", startDate: day, endDate: day } });
  const eventId = event.id;
  await prismaWithDeleted.menuSelection.create({ data: { organizationId: orgId, eventId } });
  await prismaWithDeleted.staffAssignment.create({ data: { organizationId: orgId, eventId, memberId: "m", duty: "SERVING" } });
  await prismaWithDeleted.eventTask.create({ data: { organizationId: orgId, eventId, title: "T" } });
  await prismaWithDeleted.eventLogistics.create({ data: { organizationId: orgId, eventId } });
  await prismaWithDeleted.eventStaffCount.create({ data: { organizationId: orgId, eventId, duty: "SERVING", count: 2 } });
  await prismaWithDeleted.eventRequiredInventory.create({ data: { eventId, inventoryId, quantity: 1 } });
  return orderId;
}

beforeAll(async () => {
  await prisma.organization.create({ data: { id: orgId, name: "Deleted Orders Test", slug: `deleted-${orgId.slice(0, 8)}`, createdAt: new Date() } });
  const customer = await prisma.customer.create({ data: { organizationId: orgId, name: "C", phone: "+919900000001" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: orgId, name: "Wedding" } });
  const item = await prisma.inventory.create({ data: { organizationId: orgId, name: "Rice", category: "Dry", unit: "kg" } });
  live = await makeOrder(customer.id, eventType.id, item.id, null);
  deleted = await makeOrder(customer.id, eventType.id, item.id, new Date());
  // An event and an expense with no order belong to nobody's deleted order: always shown.
  await prisma.event.create({ data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, name: "Own", startDate: day, endDate: day } });
  await prisma.expense.create({ data: { organizationId: orgId, category: "MISC", amount: 5, spentAt: day } });
});

afterAll(async () => {
  await prisma.event.deleteMany({ where: { organizationId: orgId } });
  await prisma.order.deleteMany({ where: { organizationId: orgId } });
  // The delete is not filtered: erasing a kitchen must take its deleted orders too.
  expect(await prismaWithDeleted.order.count({ where: { organizationId: orgId } })).toBe(0);
  await prisma.organization.delete({ where: { id: orgId } });
});

type Reader = { findMany(args: { where: object }): Promise<{ id: string }[]>; count(args: { where: object }): Promise<number> };
const reader = (client: typeof prisma, model: string) => (client as unknown as Record<string, Reader>)[model];
const viaEvent = ["menuSelection", "staffAssignment", "eventTask", "eventLogistics", "eventStaffCount", "eventRequiredInventory"];
const ofOrders = (model: string) => {
  const orderId = { in: [live, deleted] };
  if (model === "order") return { id: orderId };
  return viaEvent.includes(model) ? { event: { orderId } } : { orderId };
};

describe("deleted orders are hidden by the shared database client", () => {
  it.each(Object.keys(HIDDEN_WITH_ORDER))("%s: only the live order's row is read", async (model) => {
    const where = ofOrders(model);
    expect(await reader(prismaWithDeleted, model).count({ where })).toBe(2);
    expect(await reader(prisma, model).count({ where })).toBe(1);
    expect(await reader(prisma, model).findMany({ where })).toHaveLength(1);
  });

  it("keeps events and expenses that have no order", async () => {
    expect(await prisma.event.count({ where: { organizationId: orgId } })).toBe(2);
    expect(await prisma.expense.count({ where: { organizationId: orgId } })).toBe(2);
  });

  it("covers every way to read one order, and an update", async () => {
    expect(await prisma.order.findUnique({ where: { id: deleted } })).toBeNull();
    expect(await prisma.order.findFirst({ where: { id: deleted } })).toBeNull();
    await expect(prisma.order.findUniqueOrThrow({ where: { id: deleted } })).rejects.toThrow();
    await expect(prisma.order.findFirstOrThrow({ where: { id: deleted } })).rejects.toThrow();
    await expect(prisma.order.update({ where: { id: deleted }, data: { notes: "x" } })).rejects.toThrow();
    expect((await prisma.order.updateMany({ where: { id: deleted }, data: { notes: "x" } })).count).toBe(0);
    expect((await prisma.order.aggregate({ where: { organizationId: orgId }, _count: { _all: true } }))._count._all).toBe(1);
    expect((await prisma.order.groupBy({ by: ["organizationId"], where: { organizationId: orgId }, _count: { _all: true } }))[0]._count._all).toBe(1);
    expect((await prisma.order.findUnique({ where: { id: live } }))?.id).toBe(live);
    expect((await prisma.order.update({ where: { id: live }, data: { notes: "y" } })).notes).toBe("y");
  });

  it("keeps the caller's own AND and OR", async () => {
    expect(await prisma.order.count({ where: { AND: [{ organizationId: orgId }, { id: live }] } })).toBe(1);
    expect(await prisma.order.count({ where: { AND: { id: deleted } } })).toBe(0);
    expect(await prisma.order.count({ where: { OR: [{ id: live }, { id: deleted }] } })).toBe(1);
    expect(await prisma.event.count({ where: { organizationId: orgId, OR: [{ orderId: live }, { orderId: deleted }] } })).toBe(1);
  });

  it("works inside both kinds of transaction", async () => {
    const inside = await prisma.$transaction(async (tx) => [await tx.order.count({ where: { organizationId: orgId } }), await tx.event.count({ where: { organizationId: orgId } })]);
    expect(inside).toEqual([1, 2]);
    const batch = await prisma.$transaction([prisma.order.count({ where: { organizationId: orgId } }), prisma.event.count({ where: { organizationId: orgId } })]);
    expect(batch).toEqual([1, 2]);
    // A failed transaction still rolls back through the filtered client.
    await expect(prisma.$transaction(async (tx) => { await tx.order.update({ where: { id: live }, data: { notes: "lost" } }); throw new Error("stop"); })).rejects.toThrow("stop");
    expect((await prisma.order.findUnique({ where: { id: live } }))?.notes).not.toBe("lost");
  });

  it("every table linked to an order or event is hidden with it, or listed with a reason", () => {
    const schema = readFileSync(resolve(__dirname, "../../../prisma/schema.prisma"), "utf-8");
    const linked = [...schema.matchAll(/model (\w+) \{([\s\S]*?)\n\}/g)]
      .filter(([, , body]) => /^\s*\w+\s+(Order|Event)\??\s+@relation/m.test(body))
      .map(([, name]) => name.charAt(0).toLowerCase() + name.slice(1));
    const known = [...Object.keys(HIDDEN_WITH_ORDER).filter((m) => m !== "order"), ...Object.keys(NOT_ON_A_DELETED_ORDER)];
    expect(linked.sort()).toEqual(known.sort());
  });
});
