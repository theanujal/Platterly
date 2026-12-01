import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { recordOrderPayment } from "@/modules/payments/team-payments";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * `{ amount, type, method, receivedAt?, reference?, sendReceipt? }` records a payment the team took (cash, UPI, …), through the same shared change as
 * the web's Record Payment. The app also needs the paymentDetails key (mobile plan, decision 7). Filed under the order's live invoice, as on the web order page.
 */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ payments: ["create"] }, organizationId);
  await requireSensitive("paymentDetails", organizationId);
  // Another kitchen's or a made-up id: 404, not the 500 the shared change's lookup would throw.
  if ((await prisma.order.count({ where: { id, organizationId } })) === 0) notFound();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const receivedAt = typeof body?.receivedAt === "string" ? body.receivedAt : "";
  if (receivedAt && !/^\d{4}-\d{2}-\d{2}$/.test(receivedAt)) return mobileError(422, "invalid_date", "Pick the date the payment was received.");
  const invoice = await prisma.invoice.findFirst({ where: { organizationId, orderId: id, type: "INVOICE", status: { not: "CANCELLED" } }, select: { id: true } });
  const result = await recordOrderPayment(organizationId, session.user.id, {
    orderId: id,
    invoiceId: invoice?.id ?? null,
    amount: Number(body?.amount),
    type: String(body?.type ?? ""),
    method: String(body?.method ?? ""),
    receivedAt,
    reference: typeof body?.reference === "string" ? body.reference : "",
    sendReceipt: body?.sendReceipt === true,
  });
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({ message: result.message }, { headers: { "cache-control": "no-store" } });
});
