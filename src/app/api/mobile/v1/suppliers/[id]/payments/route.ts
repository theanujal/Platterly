import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { recordSupplierPayment } from "@/modules/purchasing/supplier-payment";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import type { PaymentMethod } from "@/generated/prisma/enums";

export const dynamic = "force-dynamic";
const METHODS: PaymentMethod[] = ["UPI", "CARD", "NET_BANKING", "CASH", "BANK_TRANSFER"];

/** `{ amount, paidAt (YYYY-MM-DD), method, note }`: a payment to the supplier, as the web's Record payment (same checks, `recordSupplierPayment`). */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  await requireSensitive("supplierCosts", organizationId);
  if ((await prisma.supplier.count({ where: { id, organizationId } })) === 0) notFound();
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const paidAt = typeof body.paidAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.paidAt) ? new Date(body.paidAt) : new Date(Number.NaN);
  try {
    await recordSupplierPayment(organizationId, id, { amount: Number(body.amount), paidAt, method: METHODS.includes(body.method as PaymentMethod) ? (body.method as PaymentMethod) : null, note: typeof body.note === "string" ? body.note : "" }, session.user.id);
  } catch (error) {
    return refused(error);
  }
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
