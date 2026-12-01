import { notFound } from "next/navigation";
import { hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { assertKitchenAtMyLocation, getActiveLocation } from "@/modules/locations/active-location";
import { getKitchenPrepSheet } from "@/modules/menu-approvals/menu-approval";
import { prepSheetForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web prep sheet (`kitchen-dashboard/[id]/page.tsx`), same checks: kitchen view, the locked menu (404), then the location (404). */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ kitchen: ["view"] }, organizationId);
  const [updateStage, pdf, sheet, active] = await Promise.all([
    hasPermission({ kitchen: ["updateStatus"] }, organizationId),
    hasPermission({ kitchen: ["viewPdf"] }, organizationId),
    getKitchenPrepSheet(organizationId, id),
    getActiveLocation(organizationId, session.user.id),
  ]);
  if (!sheet) notFound();
  await assertKitchenAtMyLocation(organizationId, session.user.id, sheet.selection.event.assignedKitchenId);
  return Response.json(prepSheetForApp(sheet, { updateStage, pdf, showLocation: active.enabled }), { headers: { "cache-control": "no-store" } });
});
