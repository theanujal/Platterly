import { requireActiveOrganization } from "@/lib/auth/require-session";
import { getInbox } from "@/modules/notifications/inbox";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web bell's list: the person's own in-app notifications in this kitchen (latest 20) and the unread count. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  return Response.json(await getInbox(organizationId, session.user.id), { headers: { "cache-control": "no-store" } });
});
