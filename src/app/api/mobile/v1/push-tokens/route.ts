import { prisma } from "@/lib/db";
import { requireActiveOrganization } from "@/lib/auth/require-session";
import { EXPO_PUSH_TOKEN } from "@/modules/notifications/app-push";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

const PLATFORMS = ["ios", "android"];

const readToken = async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { token?: unknown; platform?: unknown } | null;
  return { token: typeof body?.token === "string" && EXPO_PUSH_TOKEN.test(body.token) ? body.token : null, platform: typeof body?.platform === "string" && PLATFORMS.includes(body.platform) ? body.platform : null };
};

/**
 * `{ token, platform }`: this phone gets the kitchen's pushes. The token belongs to the app session that sent it (signing out forgets it), and a phone
 * that changes hands moves to the person now signed in.
 */
export const POST = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  const { token, platform } = await readToken(request);
  if (!token || !platform) return mobileError(422, "invalid_push_token", "This phone's push token was not accepted.");
  const owner = { userId: session.user.id, organizationId, sessionId: session.session.id, platform };
  await prisma.mobilePushToken.upsert({ where: { token }, create: { token, ...owner }, update: owner });
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});

/** `{ token }`: stop pushes to this phone. Only the person it belongs to can remove it. */
export const DELETE = mobileRoute(async (request: Request) => {
  const { session } = await requireActiveOrganization({ allowLocked: true });
  const { token } = await readToken(request);
  if (token) await prisma.mobilePushToken.deleteMany({ where: { token, userId: session.user.id } });
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
