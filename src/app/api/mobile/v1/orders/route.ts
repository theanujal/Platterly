import { requireActiveOrganization, requirePermission, sensitiveAccess } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listOrders } from "@/modules/orders/order";
import { ORDER_STATUS_LABEL } from "@/modules/orders/order-status";
import { orderRowForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";
import type { OrderStatus } from "@/generated/prisma/enums";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;

/**
 * The web Orders list (same permission, same `listOrders`, always at the active location), newest first, 25 at a time.
 * `?search=` order number, customer name or phone; `?status=` an order status; `?when=upcoming|past` (past = the web's Past view); `?page=` from 1. Unknown values are ignored.
 */
export const GET = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["view"] }, organizationId);
  const params = new URL(request.url).searchParams;
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "", 10) || 1);
  const status = params.get("status");
  const when = params.get("when");
  const [{ locationId }, prices] = await Promise.all([getActiveLocation(organizationId, session.user.id), sensitiveAccess(organizationId)]);
  const rows = await listOrders(organizationId, {
    locationId,
    search: params.get("search")?.trim().slice(0, 100) || undefined,
    status: status && status in ORDER_STATUS_LABEL ? (status as OrderStatus) : undefined,
    when: when === "upcoming" || when === "past" ? when : undefined,
    // Same Past view as the web (orders/page.tsx): only open orders with menu approval still outstanding.
    outstandingApproval: when === "past",
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
  });
  return Response.json({ orders: rows.slice(0, PAGE_SIZE).map((o) => orderRowForApp(o, prices)), hasMore: rows.length > PAGE_SIZE }, { headers: { "cache-control": "no-store" } });
});
