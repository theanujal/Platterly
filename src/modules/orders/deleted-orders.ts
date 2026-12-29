import "server-only";
import { prismaWithDeleted } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit/audit";
import { ValidationError } from "@/lib/errors";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { orderAt } from "@/modules/locations/scope";
import { assertWithinPlanLimit } from "@/modules/subscriptions/limits";
import { isBackdated } from "./event-date-rule";
import { lockAndReadOrder } from "./kitchen-lock";
import { listOrderHistory } from "@/modules/menu-approvals/status-history";
import { ORDER_DETAIL_INCLUDE, ORDER_LIST_INCLUDE } from "./order";

/**
 * Deleted Orders (#220): the only place that reads and recalls orders `deleteOrder` marked. Everything here uses `prismaWithDeleted`, so
 * every query names `deletedAt` itself. With a `locationId`, only that location's orders, as on the Orders page.
 */
const DAY_MS = 86_400_000;
const deletedOnly = { deletedAt: { not: null } } satisfies Prisma.OrderWhereInput;

async function withDeletedBy<T extends { deletedByUserId: string | null }>(orders: T[]): Promise<(T & { deletedByName: string | null })[]> {
  const ids = [...new Set(orders.flatMap((o) => o.deletedByUserId ?? []))];
  const users = ids.length > 0 ? await prismaWithDeleted.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const names = new Map(users.map((u) => [u.id, u.name]));
  return orders.map((o) => ({ ...o, deletedByName: names.get(o.deletedByUserId ?? "") ?? null }));
}

/** The kitchen's deleted orders, the last deleted first. */
export async function listDeletedOrders(organizationId: string, locationId?: string | null) {
  return withDeletedBy(await prismaWithDeleted.order.findMany({ where: { organizationId, ...deletedOnly, ...orderAt(locationId) }, include: ORDER_LIST_INCLUDE, orderBy: { deletedAt: "desc" } }));
}

/** One deleted order with all its details, or null (not deleted, another kitchen's, another location's). */
export async function getDeletedOrder(organizationId: string, id: string, locationId?: string | null) {
  const order = await prismaWithDeleted.order.findFirst({
    where: { id, organizationId, ...deletedOnly, ...orderAt(locationId) },
    include: { ...ORDER_DETAIL_INCLUDE, events: { include: { ...ORDER_DETAIL_INCLUDE.events.include, staffCounts: { select: { duty: true, count: true } } } }, expenses: { orderBy: { spentAt: "desc" }, select: { id: true, category: true, amount: true, spentAt: true, supplierName: true } } },
  });
  if (!order) return null;
  const [[withName], history] = await Promise.all([withDeletedBy([order]), listOrderHistory(organizationId, id, prismaWithDeleted)]);
  return { ...withName, history };
}

/**
 * Brings a deleted order back on a new first day; a several-day order's other days move along with it. The number and every price stay.
 * It starts over as Pending Review with a menu the customer has to approve again; the old links stay dead (deleteOrder revoked them).
 * People booked by name and the vehicle details belonged to the old date, so they go; the staff numbers and the tasks stay.
 * The customer is not told.
 */
export async function recallOrder(organizationId: string, id: string, eventStartDate: Date, actorUserId: string): Promise<void> {
  if (Number.isNaN(eventStartDate.getTime())) throw new ValidationError("A valid Event Start Date is required.", { key: "orders.errors.startDateRequired" });
  if (isBackdated(eventStartDate, await getTenantTimeZone(organizationId))) throw new ValidationError("Event Date can't be in the past.", { key: "orders.form.errors.dateInPast" });
  await assertWithinPlanLimit(organizationId, "maxOrders");

  await prismaWithDeleted.$transaction(
    async (tx) => {
      // Two recalls at once: the second waits here, then finds the order already back.
      await lockAndReadOrder(tx, organizationId, id, { alsoLockOrder: true });
      const order = await tx.order.findFirst({
        where: { id, organizationId, ...deletedOnly },
        include: { mealPlanEntries: { select: { id: true, date: true } }, eventVenues: { select: { id: true, date: true } }, events: { select: { id: true, startDate: true, endDate: true, tasks: { select: { id: true, dueDate: true } } } } },
      });
      if (!order) throw new ValidationError("This order is no longer in Deleted Orders.", { key: "orders.errors.alreadyRecalled" });

      const days = Math.round((eventStartDate.getTime() - order.eventStartDate.getTime()) / DAY_MS);
      const move = (date: Date) => new Date(date.getTime() + days * DAY_MS);
      // A meal and a venue are unique per day and meal, so the day being moved to must be free already: last day first when moving later.
      const inOrder = <T extends { date: Date }>(rows: T[]) => [...rows].sort((a, b) => (days > 0 ? -1 : 1) * (a.date.getTime() - b.date.getTime()));
      for (const meal of inOrder(order.mealPlanEntries)) await tx.mealPlanEntry.update({ where: { id: meal.id }, data: { date: move(meal.date) } });
      for (const venue of inOrder(order.eventVenues)) await tx.orderEventVenue.update({ where: { id: venue.id }, data: { date: move(venue.date) } });

      const tasks = order.events.flatMap((e) => e.tasks);
      const eventIds = order.events.map((e) => e.id);
      for (const event of order.events) await tx.event.update({ where: { id: event.id }, data: { startDate: move(event.startDate), endDate: move(event.endDate), status: "PENDING" } });
      for (const task of tasks) await tx.eventTask.update({ where: { id: task.id }, data: { dueDate: task.dueDate && move(task.dueDate), done: false, completedAt: null, completedByUserId: null } });
      await tx.staffAssignment.deleteMany({ where: { eventId: { in: eventIds } } });
      await tx.eventLogistics.deleteMany({ where: { eventId: { in: eventIds } } });

      const selections = { eventId: { in: eventIds } };
      await tx.menuVersion.updateMany({ where: { menuSelection: selections, supersededAt: null }, data: { supersededAt: new Date() } });
      await tx.menuSelection.updateMany({ where: selections, data: { status: "DRAFT", kitchenProductionStatus: "PENDING", submittedAt: null, lockedAt: null, customerRequestNote: null, kitchenRequestNote: null } });

      await tx.order.update({ where: { id }, data: { deletedAt: null, deletedByUserId: null, status: "PENDING_REVIEW", eventStartDate: move(order.eventStartDate), eventEndDate: move(order.eventEndDate) } });

      // Reminders go out once per order and task (`alreadySent` in notifications/triggers.ts); those sent for the old date must not
      // silence the ones for the new date. The messages themselves stay in the history.
      await tx.$executeRaw`
        UPDATE "notification" SET "payload" = jsonb_set("payload", '{dedupeKey}', to_jsonb(("payload"->>'dedupeKey') || ':before-recall'))
        WHERE "organizationId" = ${organizationId} AND split_part("payload"->>'dedupeKey', ':', 1) = ANY(${[id, ...tasks.map((t) => t.id)]}::text[])`;

      // Written here and not through `recordStatusChange`, which would message the customer.
      const actor = await tx.user.findUnique({ where: { id: actorUserId }, select: { name: true } });
      await tx.statusChange.create({
        data: { organizationId, orderId: id, subject: "ORDER", fromStatus: order.status, toStatus: "PENDING_REVIEW", source: "MANUAL", reason: "Recalled from Deleted Orders", actorUserId, actorName: actor?.name ?? null },
      });
      const day = (date: Date) => date.toISOString().slice(0, 10);
      await audit(
        {
          organizationId,
          actorUserId,
          action: "order.recall",
          recordType: "Order",
          recordId: id,
          before: { status: order.status, eventStartDate: day(order.eventStartDate), eventEndDate: day(order.eventEndDate) },
          after: { status: "PENDING_REVIEW", eventStartDate: day(move(order.eventStartDate)), eventEndDate: day(move(order.eventEndDate)) },
        },
        tx,
      );
    },
    { timeout: 20_000 },
  );
}
