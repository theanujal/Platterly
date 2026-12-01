import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { cancelPurchaseOrder } from "@/modules/purchasing/purchase-order";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import { ownOrder } from "@/modules/mobile-api/purchasing";

export const dynamic = "force-dynamic";

/** Cancel a draft or an ordered order that has received nothing (web: Cancel order). */
export const POST = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  await ownOrder(organizationId, session.user.id, id);
  try {
    await cancelPurchaseOrder(organizationId, id, session.user.id);
  } catch (error) {
    return refused(error);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
