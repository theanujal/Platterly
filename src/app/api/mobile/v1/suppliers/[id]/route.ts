import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { getSupplierBalance, listSupplierPayments } from "@/modules/purchasing/supplier-payment";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * A supplier's money, as the web's supplier page shows it: outstanding balance (received at the prices paid, less paid) and the last 50 payments.
 * All of it is supplier costs, so it needs the supplierCosts key (the web hides it without). Managing the supplier itself stays on the web.
 */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  await requireSensitive("supplierCosts", organizationId);
  const supplier = await prisma.supplier.findFirst({ where: { id, organizationId }, select: { id: true, name: true, phone: true } });
  if (!supplier) notFound();
  const [balance, payments, record, del] = await Promise.all([
    getSupplierBalance(organizationId, id),
    listSupplierPayments(organizationId, id),
    hasPermission({ inventory: ["edit"] }, organizationId),
    hasPermission({ inventory: ["delete"] }, organizationId),
  ]);
  return Response.json(
    { supplier, balance, payments: payments.map((p) => ({ id: p.id, amount: Number(p.amount), paidAt: p.paidAt.toISOString().slice(0, 10), method: p.method, note: p.note })), can: { record, delete: del } },
    { headers: { "cache-control": "no-store" } },
  );
});
