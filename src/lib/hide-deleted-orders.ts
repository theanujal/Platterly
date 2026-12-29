import { Prisma } from "@/generated/prisma/client";

/**
 * A deleted order is only marked (`Order.deletedAt`, #220). This extension leaves marked orders, and everything that hangs off
 * them, out of every read and update made through `prisma`, so no screen has to remember to. `prismaWithDeleted` sees them.
 *
 * It works on the table being asked for, NOT on relations loaded or counted with it (`include: { orders: … }`, `_count`,
 * `orders: { some: … }`): those need their own `deletedAt: null`. Raw SQL is not filtered either. Deletes are left alone on
 * purpose, so erasing a kitchen still removes everything.
 */
const ofLiveOrder = { order: { deletedAt: null } };
/** An event or expense can exist with no order; it has no mark of its own and follows its order. */
const ofLiveOrderOrNone: { OR: [{ orderId: null }, typeof ofLiveOrder] } = { OR: [{ orderId: null }, ofLiveOrder] };
const ofLiveEvent = { event: ofLiveOrderOrNone };

/** The same rules, for a relation counted or loaded with another table. */
export const LIVE_EVENT = ofLiveOrderOrNone satisfies Prisma.EventWhereInput;
export const LIVE_EXPENSE = ofLiveOrderOrNone satisfies Prisma.ExpenseWhereInput;

export const HIDDEN_WITH_ORDER: Record<string, object> = {
  order: { deletedAt: null },
  event: ofLiveOrderOrNone,
  expense: ofLiveOrderOrNone,
  mealPlanEntry: ofLiveOrder,
  orderItem: ofLiveOrder,
  orderEventVenue: ofLiveOrder,
  statusChange: ofLiveOrder,
  paymentLink: ofLiveOrder,
  menuSelection: ofLiveEvent,
  staffAssignment: ofLiveEvent,
  eventTask: ofLiveEvent,
  eventLogistics: ofLiveEvent,
  eventStaffCount: ofLiveEvent,
  eventRequiredInventory: ofLiveEvent,
};

/** Linked to an order but not filtered, and why. The test fails when a new table is in neither list. */
export const NOT_ON_A_DELETED_ORDER: Record<string, string> = {
  invoice: "an order with an invoice cannot be deleted",
  payment: "an order with a payment cannot be deleted",
};

const FILTERED = new Set(["findFirst", "findFirstOrThrow", "findMany", "findUnique", "findUniqueOrThrow", "count", "aggregate", "groupBy", "update", "updateMany", "updateManyAndReturn"]);

export const hideDeletedOrders = Prisma.defineExtension({
  name: "hide-deleted-orders",
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        const rule = HIDDEN_WITH_ORDER[model.charAt(0).toLowerCase() + model.slice(1)];
        if (!rule || !FILTERED.has(operation)) return query(args);
        const where = (args as { where?: { AND?: object | object[] } } | undefined)?.where;
        // The unique key stays at the top level, where findUnique and update need it.
        return query({ ...args, where: { ...where, AND: [where?.AND ?? [], rule].flat() } } as typeof args);
      },
    },
  },
});
