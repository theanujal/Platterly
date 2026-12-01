import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { deleteSupplierPayment } from "@/modules/purchasing/supplier-payment";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** Delete a supplier payment (web: the payment's Delete), same checks. Another business's or a made-up id is a 404. */
export const DELETE = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["delete"] }, organizationId);
  await requireSensitive("supplierCosts", organizationId);
  if ((await prisma.supplierPayment.count({ where: { id, organizationId } })) === 0) notFound();
  await deleteSupplierPayment(organizationId, id, session.user.id);
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
