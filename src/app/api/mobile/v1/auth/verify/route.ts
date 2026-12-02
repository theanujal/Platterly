import { auth } from "@/lib/auth/auth";
import { verifySignInCode } from "@/modules/mobile-api/sign-in-code";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";
import { publicActionLimited } from "@/lib/public-rate-limit";

export const dynamic = "force-dynamic";

/**
 * App sign-in, step 2: the right code gives the app a session token of its own, a session row like a browser's, so sign-out, removal from the team and a
 * Platform sign-out (back-channel logout) end it the same way.
 */
export const POST = mobileRoute(async (request: Request) => {
  // 5 tries per code already; this caps one address trying many emails (30 an hour).
  if (await publicActionLimited("mobile-sign-in-verify", 30)) return mobileError(429, "too_many_requests", "Too many tries. Wait a while, then try again.");
  const body = (await request.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
  const signedIn = typeof body?.email === "string" && typeof body.code === "string" ? await verifySignInCode(body.email, body.code) : null;
  if (!signedIn) return mobileError(400, "invalid_code", "That code is not right, or it has expired. Check it, or ask for a new one.");
  const context = await auth.$context;
  const session = await context.internalAdapter.createSession(signedIn.userId, false, { activeOrganizationId: signedIn.organizationId, userAgent: "caterly-mobile" });
  return Response.json({ token: session.token }, { headers: { "cache-control": "no-store" } });
});
