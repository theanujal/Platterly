import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { markOrdered } from "@/modules/purchasing/purchase-order";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import { ownOrder } from "@/modules/mobile-api/purchasing";

export const dynamic = "force-dynamic";

/** Draft to Ordered, after the person confirms they sent it (web: "Yes, I sent it" / Mark as ordered). */
export const POST = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  await ownOrder(organizationId, session.user.id, id);
  try {
    await markOrdered(organizationId, id, session.user.id);
  } catch (error) {
    return refused(error);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
