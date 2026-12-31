import { canSee, hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { assertSharedOrAtMyLocation } from "@/modules/locations/active-location";
import { deletePurchaseOrder, getPurchaseOrder, listReceipts, receivedValueOf, updatePurchaseOrder } from "@/modules/purchasing/purchase-order";
import { purchaseOrderForApp } from "@/modules/mobile-api/serialize";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import { notFound } from "next/navigation";
import { orderInput, ownOrder } from "@/modules/mobile-api/purchasing";
import { getChatChannels } from "@/lib/settings/chat-channels";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };

/** The web's purchase order page (`(app)/purchasing/[id]/page.tsx`): same checks; prices only with the supplierCosts key. */
export const GET = mobileRoute(async (_request: Request, { params }: Context) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  const po = await getPurchaseOrder(organizationId, id);
  if (!po) notFound();
  await assertSharedOrAtMyLocation(organizationId, session.user.id, po.kitchenId);
  const [receipts, received, costs, edit, del, chat] = await Promise.all([
    listReceipts(organizationId, po.id),
    receivedValueOf(po.id),
    canSee("supplierCosts", organizationId),
    hasPermission({ inventory: ["edit"] }, organizationId),
    hasPermission({ inventory: ["delete"] }, organizationId),
    getChatChannels(organizationId),
  ]);
  return Response.json(purchaseOrderForApp(po, receipts, received, costs, { edit, delete: del }, chat), { headers: { "cache-control": "no-store" } });
});

/** Edit a draft, as the web's Edit page: `{ supplierId, notes, items }` (only a draft; `updatePurchaseOrder` checks it). */
export const PUT = mobileRoute(async (request: Request, { params }: Context) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  await ownOrder(organizationId, session.user.id, id);
  try {
    await updatePurchaseOrder(organizationId, id, orderInput(await request.json().catch(() => null)), session.user.id);
  } catch (error) {
    return refused(error);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});

/** Delete a draft or cancelled order (web: Delete). */
export const DELETE = mobileRoute(async (_request: Request, { params }: Context) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["delete"] }, organizationId);
  await ownOrder(organizationId, session.user.id, id);
  try {
    await deletePurchaseOrder(organizationId, id, session.user.id);
  } catch (error) {
    return refused(error);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
