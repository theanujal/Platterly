import { requestSignInCode } from "@/modules/mobile-api/sign-in-code";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";
import { publicActionLimited } from "@/lib/public-rate-limit";

export const dynamic = "force-dynamic";

/** App sign-in, step 1: sends a code to the email (and WhatsApp). The same answer whether or not the email has an account. At most 10 requests an hour per visitor address, so no one can make us mail or WhatsApp other people's addresses in bulk. */
export const POST = mobileRoute(async (request: Request) => {
  if (await publicActionLimited("mobile-sign-in-code", 10)) return mobileError(429, "too_many_requests", "Too many tries. Wait a while, then try again.");
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  if (typeof body?.email === "string") await requestSignInCode(body.email);
  return Response.json({ sent: true }, { headers: { "cache-control": "no-store" } });
});
