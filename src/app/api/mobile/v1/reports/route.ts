import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { activeLocationName, reportAccess } from "@/modules/mobile-api/finance";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web Reports page's tabs for this person, in the web's order, and the location the figures are for (null: the whole business). */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ reports: ["view"] }, organizationId);
  const [access, location] = await Promise.all([reportAccess(organizationId), activeLocationName(organizationId, session.user.id)]);
  return Response.json({ tabs: access.tabs, location: location.name }, { headers: { "cache-control": "no-store" } });
});
