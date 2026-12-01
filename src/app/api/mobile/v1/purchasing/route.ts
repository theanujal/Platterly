import { canSee, hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { createPurchaseOrder, listPurchaseOrders } from "@/modules/purchasing/purchase-order";
import { PO_STATUS_LABEL } from "@/modules/purchasing/po-math";
import { purchaseOrderRowForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import { orderInput } from "@/modules/mobile-api/purchasing";
import type { PurchaseOrderStatus } from "@/generated/prisma/enums";

export const dynamic = "force-dynamic";
const STATUSES = Object.keys(PO_STATUS_LABEL) as PurchaseOrderStatus[];

/** The web's Stock & Supplies list (`(app)/purchasing/page.tsx`): same checks, `?status=` filter, the active location's orders plus shared ones. */
export const GET = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  const status = new URL(request.url).searchParams.get("status");
  const filter = STATUSES.includes(status as PurchaseOrderStatus) ? (status as PurchaseOrderStatus) : undefined;
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const [orders, create, costs] = await Promise.all([listPurchaseOrders(organizationId, filter, undefined, locationId), hasPermission({ inventory: ["create"] }, organizationId), canSee("supplierCosts", organizationId)]);
  return Response.json({ can: { create }, orders: orders.map((po) => purchaseOrderRowForApp(po, costs)) }, { headers: { "cache-control": "no-store" } });
});

/** `{ supplierId, notes, items: [{ inventoryId, quantity }] }`: a new draft for the active location, as the web's New order (`createPurchaseOrder` checks the rest). */
export const POST = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["create"] }, organizationId);
  const input = orderInput(await request.json().catch(() => null));
  try {
    const { locationId } = await getActiveLocation(organizationId, session.user.id);
    const po = await createPurchaseOrder(organizationId, { ...input, locationId }, session.user.id);
    return Response.json({ id: po.id }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return refused(error);
  }
});
