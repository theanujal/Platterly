import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { addDaysIso, zonedStartOfDay } from "@/lib/time/date-range";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import { orderAt } from "@/modules/locations/scope";
import { netTotal } from "@/modules/orders/order-tax";
import { computeEvents, computeKitchens, computeSales, monthKey, monthLabel, type ReportOrder, type ReportOrderStatus } from "./report-math";

/**
 * Chunk 17.1 — loads the rows the Sales and Events reports are built from. One kitchen (`{ organizationId }`) or the
 * whole platform (`{ all: true }`, Super Admin only; the caller must have checked that). The figures themselves come
 * from `report-math.ts`.
 */
export type ReportScope = { organizationId: string; locationId?: string | null } | { all: true };
export interface ReportRange {
  from: Date | null;
  to: Date | null;
}

export const scopeWhere = (scope: ReportScope) => ("organizationId" in scope ? { organizationId: scope.organizationId } : {});
/** Chunk 23: orders only, limited to one location when the scope has one. */
export const orderScope = (scope: ReportScope) => ({ ...scopeWhere(scope), ...orderAt("organizationId" in scope ? scope.locationId : null) });
/** Customers and quotations belong to no location, so a location-scoped report leaves them out. */
export const byLocation = (scope: ReportScope) => "organizationId" in scope && Boolean(scope.locationId);

/** The kitchen's own time zone (#206); all kitchens together are counted in India time. */
export const scopeTimeZone = async (scope: ReportScope): Promise<string> => ("organizationId" in scope ? getTenantTimeZone(scope.organizationId) : DEFAULT_TIME_ZONE);

/** `from` and `to` are calendar dates (both included): the kitchen's days for "when it was created", "UTC" for a stored calendar date. */
export function dateFilter(range: ReportRange, timeZone: string): { gte?: Date; lt?: Date } | undefined {
  if (!range.from && !range.to) return undefined;
  const startOf = (date: Date, plusDays = 0) => zonedStartOfDay(addDaysIso(date.toISOString().slice(0, 10), plusDays), timeZone);
  return {
    ...(range.from ? { gte: startOf(range.from) } : {}),
    ...(range.to ? { lt: startOf(range.to, 1) } : {}),
  };
}

const orderSelect = {
  id: true,
  orderNumber: true,
  status: true,
  total: true,
  taxTotal: true,
  createdAt: true,
  eventStartDate: true,
  totalParticipants: true,
  organizationId: true,
  organization: { select: { name: true } },
  eventType: { select: { name: true } },
  customer: { select: { name: true } },
} satisfies Prisma.OrderSelect;

type OrderRowFromDb = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;

const toReportOrder = (o: OrderRowFromDb): ReportOrder => ({
  id: o.id,
  orderNumber: o.orderNumber,
  customerName: o.customer.name,
  status: o.status as ReportOrderStatus,
  // Revenue: the total without the tax on top (W6), which is not the kitchen's money.
  total: netTotal(o),
  createdAt: o.createdAt,
  eventStartDate: o.eventStartDate,
  guests: o.totalParticipants,
  eventType: o.eventType?.name ?? null,
  kitchenId: o.organizationId,
  kitchenName: o.organization.name,
});

export async function loadSalesReport(scope: ReportScope, range: ReportRange) {
  const timeZone = await scopeTimeZone(scope);
  const created = dateFilter(range, timeZone);
  const [orders, customers, quotations] = await Promise.all([
    prisma.order.findMany({ where: { ...orderScope(scope), ...(created ? { createdAt: created } : {}) }, select: orderSelect }),
    byLocation(scope) ? Promise.resolve([]) : prisma.customer.findMany({ where: { ...scopeWhere(scope), ...(created ? { createdAt: created } : {}) }, select: { createdAt: true, orders: { where: { deletedAt: null }, select: { id: true }, take: 1 } } }),
    byLocation(scope) ? Promise.resolve([]) : prisma.quotation.findMany({ where: { ...scopeWhere(scope), ...(created ? { createdAt: created } : {}) }, select: { total: true, taxTotal: true, status: true } }),
  ]);
  const reportOrders = orders.map(toReportOrder);
  return {
    ...computeSales(
      reportOrders,
      customers.map((c) => ({ createdAt: c.createdAt, hasOrder: c.orders.length > 0 })),
      quotations.map((q) => ({ total: netTotal(q), status: q.status })),
      timeZone,
    ),
    kitchens: "all" in scope ? computeKitchens(reportOrders) : [],
  };
}

export async function loadEventsReport(scope: ReportScope, range: ReportRange) {
  const when = dateFilter(range, "UTC");
  const orders = await prisma.order.findMany({ where: { ...orderScope(scope), ...(when ? { eventStartDate: when } : {}) }, select: orderSelect });
  return computeEvents(orders.map(toReportOrder));
}

/** Platform view: how many new caterers joined each month (within the range, by when they signed up). */
export async function loadSignupsByMonth(range: ReportRange) {
  const created = dateFilter(range, DEFAULT_TIME_ZONE);
  const [orgs, total] = await Promise.all([
    prisma.organization.findMany({ where: created ? { createdAt: created } : {}, select: { createdAt: true } }),
    prisma.organization.count(),
  ]);
  const map = new Map<string, number>();
  for (const o of orgs) map.set(monthKey(o.createdAt, DEFAULT_TIME_ZONE), (map.get(monthKey(o.createdAt, DEFAULT_TIME_ZONE)) ?? 0) + 1);
  return {
    total,
    inRange: orgs.length,
    byMonth: [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, count]) => ({ month, label: monthLabel(month), count })),
  };
}
