import { assertEventOrderNotCompleted } from "@/modules/orders/order-guard";
import { assertOrderNotKitchenLocked } from "@/modules/orders/kitchen-lock";
import { moveOrderTax } from "@/modules/orders/order";
import { locationInUse } from "@/modules/locations/locations";
import { defaultOrderTax } from "@/modules/payments/tax-settings";
import "server-only";
import { assertOwnedRefs } from "@/lib/tenant-refs";
import { assertWithinPlanLimit } from "@/modules/subscriptions/limits";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import type { Prisma } from "@/generated/prisma/client";
import type { EventStatus } from "@/generated/prisma/enums";

export interface RequiredInventoryInput {
  inventoryId: string;
  quantity: number;
}

export interface EventInput {
  customerId: string;
  eventTypeId: string;
  assignedKitchenId?: string | null;
  name: string;
  startDate: Date;
  endDate: Date;
  venue?: string;
  guestCount?: number | null;
  notes?: string;
  status?: EventStatus;
  /** Full replacement of this Event's required-inventory list. */
  requiredInventory?: RequiredInventoryInput[];
}

type Db = Prisma.TransactionClient | typeof prisma;

async function replaceRequiredInventory(eventId: string, items: RequiredInventoryInput[] | undefined, db: Db = prisma) {
  if (items === undefined) return;
  await db.eventRequiredInventory.deleteMany({ where: { eventId } });
  if (items.length === 0) return;
  await db.eventRequiredInventory.createMany({
    data: items.map((item) => ({ eventId, inventoryId: item.inventoryId, quantity: item.quantity })),
  });
}

export interface EventOperationsPatch {
  /** null clears the assignment. */
  assignedKitchenId?: string | null;
  status?: EventStatus;
  /** Full replacement of the required-inventory list. */
  requiredInventory?: RequiredInventoryInput[];
}

/**
 * The operational fields the Order page edits in place (AJ, 2026-09-27) — the
 * assigned kitchen, the event status and the required inventory. Everything
 * else on an Event (type, dates, venue, guests) follows its Order, so this is
 * deliberately not the full `updateEvent`.
 *
 * Moving it to another location can change its order's tax (W6). `tax` says whether it did, for the person who moved it; null when
 * there is nothing to say.
 */
export async function updateEventOperations(organizationId: string, id: string, patch: EventOperationsPatch, actorUserId: string) {
  await assertEventOrderNotCompleted(organizationId, id);
  const before = await prisma.event.findFirstOrThrow({ where: { id, organizationId } });
  if (patch.assignedKitchenId) {
    const kitchen = await prisma.kitchen.findFirst({ where: { id: patch.assignedKitchenId, organizationId }, select: { id: true } });
    if (!kitchen) throw new Error("That kitchen doesn't exist.");
  }
  const move = await locationMove(organizationId, before, patch.assignedKitchenId);
  return prisma.$transaction(
    async (tx) => {
      // First, so the order's locks are taken before anything is written.
      const changed = move && (await moveOrderTax(tx, organizationId, move.orderId, move.from, move.to, actorUserId));
      const after = await tx.event.update({
        where: { id },
        data: { assignedKitchenId: patch.assignedKitchenId, status: patch.status },
      });
      await replaceRequiredInventory(id, patch.requiredInventory, tx);

      await audit(
        {
          organizationId,
          actorUserId,
          action: "event.update_operations",
          recordType: "Event",
          recordId: id,
          before: JSON.parse(JSON.stringify(before)),
          after: JSON.parse(JSON.stringify(after)),
        },
        tx,
      );
      return { event: after, tax: move && changed !== null ? { changed: changed === true, location: move.location } : null };
    },
    { timeout: 20_000 },
  );
}

/** The tax of the two locations when an order's event moves between them; null when it does not move, or multiple locations are off. */
async function locationMove(organizationId: string, event: { orderId: string | null; assignedKitchenId: string | null }, target: string | null | undefined) {
  if (!event.orderId || target === undefined || target === event.assignedKitchenId) return null;
  const location = await locationInUse(organizationId, target);
  if (!location) return null;
  const [from, to] = await Promise.all([defaultOrderTax(organizationId, event.assignedKitchenId), defaultOrderTax(organizationId, target)]);
  return { orderId: event.orderId, location: location.name, from, to };
}

/** Pass a transaction client as `db` to make the event part of a larger all-or-nothing change (the checks above it are read-only). */
export async function createEvent(organizationId: string, input: EventInput, actorUserId?: string, db: Db = prisma) {
  await assertWithinPlanLimit(organizationId, "maxEvents");
  await assertOwnedRefs(organizationId, { customerId: input.customerId, eventTypeId: input.eventTypeId, kitchenId: input.assignedKitchenId });
  const event = await db.event.create({
    data: {
      organizationId,
      customerId: input.customerId,
      eventTypeId: input.eventTypeId,
      assignedKitchenId: input.assignedKitchenId,
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate,
      venue: input.venue,
      guestCount: input.guestCount,
      notes: input.notes,
      status: input.status ?? "PENDING",
    },
  });
  await replaceRequiredInventory(event.id, input.requiredInventory, db);

  await audit(
    {
      organizationId,
      actorUserId,
      action: "event.create",
      recordType: "Event",
      recordId: event.id,
      after: JSON.parse(JSON.stringify(event)),
    },
    db,
  );

  return event;
}

export async function updateEvent(organizationId: string, id: string, input: EventInput, actorUserId: string) {
  const before = await prisma.event.findFirstOrThrow({ where: { id, organizationId } });
  // An event's type, dates, venue and guests follow its order, so an order that has reached the kitchen can't be changed from here either.
  await prisma.$transaction((tx) => assertOrderNotKitchenLocked(tx, organizationId, before.orderId));
  await assertOwnedRefs(organizationId, { customerId: input.customerId, eventTypeId: input.eventTypeId, kitchenId: input.assignedKitchenId });

  const after = await prisma.event.update({
    where: { id },
    data: {
      customerId: input.customerId,
      eventTypeId: input.eventTypeId,
      assignedKitchenId: input.assignedKitchenId,
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate,
      venue: input.venue,
      guestCount: input.guestCount,
      notes: input.notes,
      status: input.status ?? before.status,
    },
  });
  await replaceRequiredInventory(id, input.requiredInventory);

  await audit({
    organizationId,
    actorUserId,
    action: "event.update",
    recordType: "Event",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
    after: JSON.parse(JSON.stringify(after)),
  });

  return after;
}

/** Hard delete — nothing references Event yet (Chunk 10's Order.eventId, once it exists, will be the first). EventRequiredInventory cascades. */
export async function deleteEvent(organizationId: string, id: string, actorUserId: string) {
  const before = await prisma.event.findFirstOrThrow({ where: { id, organizationId } });
  await prisma.$transaction((tx) => assertOrderNotKitchenLocked(tx, organizationId, before.orderId));
  await prisma.event.delete({ where: { id } });

  await audit({
    organizationId,
    actorUserId,
    action: "event.delete",
    recordType: "Event",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
  });
}

export interface EventListFilter {
  status?: EventStatus;
  assignedKitchenId?: string;
  search?: string;
}

/** Events Dashboard (Updated doc §9): search + status filter + location(Kitchen) filter. */
export async function listEvents(organizationId: string, filter?: EventListFilter) {
  return prisma.event.findMany({
    where: {
      organizationId,
      status: filter?.status,
      assignedKitchenId: filter?.assignedKitchenId,
      name: filter?.search ? { contains: filter.search, mode: "insensitive" } : undefined,
    },
    include: {
      customer: { select: { id: true, name: true } },
      eventType: { select: { id: true, name: true, icon: true } },
      assignedKitchen: { select: { id: true, name: true } },
    },
    orderBy: { startDate: "desc" },
  });
}

/**
 * Feeds the Events Dashboard's location filter and the Event form's
 * assignedKitchen picker. Only one default Kitchen is usable until Chunk
 * 23's multi-location UI, but the query/picker is written correctly for
 * when more exist.
 */
export async function listKitchens(organizationId: string) {
  return prisma.kitchen.findMany({ where: { organizationId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
}

export async function getEvent(organizationId: string, id: string) {
  return prisma.event.findFirst({
    where: { id, organizationId },
    include: {
      customer: true,
      eventType: true,
      assignedKitchen: true,
      requiredInventory: { include: { inventory: { select: { id: true, name: true, unit: true, stockCount: true } } } },
    },
  });
}
