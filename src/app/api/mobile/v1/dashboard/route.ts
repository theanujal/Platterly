import { hasPermission, requireActiveOrganization, sensitiveAccess } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { getDashboardSnapshot } from "@/app/(app)/dashboard/_data";
import { dashboardForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web dashboard's figures for the active location, cut down by the same permission and sensitive-data checks as `dashboard/page.tsx`. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  const [prices, orders, inventory, kitchen, { locationId }] = await Promise.all([
    sensitiveAccess(organizationId),
    hasPermission({ orders: ["view"] }, organizationId),
    hasPermission({ inventory: ["view"] }, organizationId),
    hasPermission({ kitchen: ["view"] }, organizationId),
    getActiveLocation(organizationId, session.user.id),
  ]);
  const snapshot = await getDashboardSnapshot(organizationId, locationId);
  const body = dashboardForApp(snapshot, { orders, inventory, kitchen, orderPrices: prices.orderPrices, paymentDetails: prices.paymentDetails });
  return Response.json(body, { headers: { "cache-control": "no-store" } });
});
