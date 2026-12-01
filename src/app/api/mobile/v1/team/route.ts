import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getSetting } from "@/lib/settings/settings";
import { DEFAULT_TEAM_PRIVACY, TEAM_PRIVACY_KEY, type TeamPrivacySettings } from "@/app/(app)/settings/(sections)/team/types";
import { applyTeamPrivacy, listMembers } from "@/modules/team/team";
import { getLocationSettings } from "@/modules/locations/locations";
import { memberForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web's Team Members tab (`settings/(sections)/team/page.tsx`), view only: same users:view check and the same Privacy tab rules. Invites and role edits stay on the web. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ users: ["view"] }, organizationId);
  const [all, privacy, locations] = await Promise.all([
    listMembers(organizationId),
    getSetting<TeamPrivacySettings>(organizationId, TEAM_PRIVACY_KEY),
    getLocationSettings(organizationId),
  ]);
  const viewer = { userId: session.user.id, role: all.find((m) => m.userId === session.user.id)?.role ?? "staff" };
  const members = applyTeamPrivacy(all, viewer, privacy ?? DEFAULT_TEAM_PRIVACY).map((m) => memberForApp(m, session.user.id, locations.enabled));
  return Response.json({ members }, { headers: { "cache-control": "no-store" } });
});
