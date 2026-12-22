import { forbidden } from "next/navigation";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { loadEventsReport, loadSalesReport } from "@/modules/reports/reports";
import { loadFinanceReport, loadInventoryReport, loadMenuReport, loadStorefrontReport } from "@/modules/reports/more-reports";
import { activeLocationName, rangeForApp, rangeFromUrl, reportAccess } from "@/modules/mobile-api/finance";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * One web Reports tab, view only: the same checks (reports:view, then the tab must be one the web page would show), the same loader and the
 * active location. A tab the person may not open is refused, never swapped for another. Dates arrive as ISO strings.
 */
export const GET = mobileRoute(async (request: Request, { params }: { params: Promise<{ tab: string }> }) => {
  const { tab } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ reports: ["view"] }, organizationId);
  const access = await reportAccess(organizationId);
  if (!access.tabs.includes(tab)) forbidden();
  const location = await activeLocationName(organizationId, session.user.id);
  const range = await rangeFromUrl(request, organizationId);
  const scope = { organizationId, locationId: location.locationId };
  const data =
    tab === "sales"
      ? await loadSalesReport(scope, range)
      : tab === "events"
        ? await loadEventsReport(scope, range)
        : tab === "menu"
          ? await loadMenuReport(scope, range)
          : tab === "inventory"
            ? await loadInventoryReport(scope, range)
            : tab === "finance"
              ? await loadFinanceReport(scope, range)
              : await loadStorefrontReport(scope, range, { recent: access.recent }).then((s) => ({ ...s, recent: access.recent ? s.recent : null }));
  return Response.json({ range: rangeForApp(range), tab, location: location.name, can: { openOrders: access.openOrders }, data }, { headers: { "cache-control": "no-store" } });
});
