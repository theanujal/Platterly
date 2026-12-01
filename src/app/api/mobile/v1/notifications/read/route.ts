import { requireActiveOrganization } from "@/lib/auth/require-session";
import { markAllRead, markRead } from "@/modules/notifications/inbox";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** `{ id }` marks one of the person's own notifications read (anyone else's id matches nothing); an empty body marks all of them. */
export const POST = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  await (typeof body?.id === "string" ? markRead(organizationId, session.user.id, body.id) : markAllRead(organizationId, session.user.id));
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
