import { hasPermission, requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listOverdueOrders } from "@/modules/orders/order";
import { overdueRowForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web's Overdue Payments page (`(app)/overdue-payments/page.tsx`), same checks: finished events still owing money, longest overdue first. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ payments: ["view"] }, organizationId);
  await requireSensitive("paymentDetails", organizationId);
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const [rows, record, openOrders] = await Promise.all([
    listOverdueOrders(organizationId, locationId),
    hasPermission({ payments: ["create"] }, organizationId),
    // The order page needs orders:edit, which e.g. the Accounts team does not have.
    hasPermission({ orders: ["edit"] }, organizationId),
  ]);
  return Response.json({ can: { record, openOrders }, rows: rows.map(overdueRowForApp) }, { headers: { "cache-control": "no-store" } });
});
