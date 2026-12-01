import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { rejectOrderPayment } from "@/modules/payments/team-payments";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** Rejects a customer's waiting UPI claim (the money never arrived), through the same shared change as the web's Reject button. */
export const POST = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  await requireSensitive("paymentDetails", organizationId);
  // Another kitchen's or a made-up id: 404, not the 500 the shared change's lookup would throw.
  if ((await prisma.payment.count({ where: { id, organizationId } })) === 0) notFound();
  const result = await rejectOrderPayment(organizationId, session.user.id, id);
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({}, { headers: { "cache-control": "no-store" } });
});
