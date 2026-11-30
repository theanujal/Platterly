import { requestSignInCode } from "@/modules/mobile-api/sign-in-code";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** App sign-in, step 1: sends a code to the email (and WhatsApp). The same answer whether or not the email has an account. */
export const POST = mobileRoute(async (request: Request) => {
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  if (typeof body?.email === "string") await requestSignInCode(body.email);
  return Response.json({ sent: true }, { headers: { "cache-control": "no-store" } });
});
