import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { confirmOrderPayment } from "@/modules/payments/team-payments";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** `{ sendReceipt? }` confirms a customer's waiting UPI claim, through the same shared change as the web's Confirm button. */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  await requireSensitive("paymentDetails", organizationId);
  // Another kitchen's or a made-up id: 404, not the 500 the shared change's lookup would throw.
  if ((await prisma.payment.count({ where: { id, organizationId } })) === 0) notFound();
  const body = (await request.json().catch(() => null)) as { sendReceipt?: unknown } | null;
  const result = await confirmOrderPayment(organizationId, session.user.id, id, body?.sendReceipt === true);
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({ message: result.message }, { headers: { "cache-control": "no-store" } });
});
