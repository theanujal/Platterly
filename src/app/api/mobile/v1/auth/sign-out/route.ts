import { prisma } from "@/lib/db";
import { requireSession } from "@/lib/auth/require-session";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** Ends this app's session only (the bearer token's row); the person's web and other devices stay signed in. */
export const POST = mobileRoute(async () => {
  const session = await requireSession();
  await prisma.session.deleteMany({ where: { id: session.session.id } });
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
