import { hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { getKitchenRules } from "@/modules/kitchen/kitchen-rules";
import { listKitchenProductionBoard } from "@/modules/menu-approvals/menu-approval";
import { kitchenBoardItemForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web Kitchen Dashboard: locked menus from today through the Kitchen Rules' window, nearest first, at the active location. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  const active = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ kitchen: ["view"] }, organizationId);
  const [items, { daysBeforeEvent }, updateStage, pdf] = await Promise.all([
    listKitchenProductionBoard(organizationId, active.locationId),
    getKitchenRules(organizationId),
    hasPermission({ kitchen: ["updateStatus"] }, organizationId),
    hasPermission({ kitchen: ["viewPdf"] }, organizationId),
  ]);
  return Response.json(
    { windowDays: daysBeforeEvent, can: { updateStage, pdf }, items: items.map((s) => kitchenBoardItemForApp(s, active.enabled)) },
    { headers: { "cache-control": "no-store" } },
  );
});
