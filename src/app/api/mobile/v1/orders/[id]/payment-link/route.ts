import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { generateQrCodeDataUrl } from "@/lib/secure-access/qr";
import { createOrderPaymentLink } from "@/modules/payments/team-payments";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * `{ kind: "ADVANCE" | "BALANCE" | "CUSTOM", amount? }` makes a payment link through the same shared change as the web's Create Payment Link, and
 * answers its URL and a QR (PNG data URL) for the customer to scan off the phone. The app shares the link itself (the phone's share sheet), so nothing is emailed.
 */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ payments: ["create"] }, organizationId);
  await requireSensitive("paymentDetails", organizationId);
  // Another kitchen's or a made-up id: 404, not the 500 the shared change's lookup would throw.
  if ((await prisma.order.count({ where: { id, organizationId } })) === 0) notFound();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const invoice = await prisma.invoice.findFirst({ where: { organizationId, orderId: id, type: "INVOICE", status: { not: "CANCELLED" } }, select: { id: true } });
  const result = await createOrderPaymentLink(organizationId, session.user.id, {
    orderId: id,
    invoiceId: invoice?.id ?? null,
    kind: body?.kind,
    amount: body?.amount === undefined ? undefined : Number(body.amount),
    send: false,
  });
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({ url: result.url, amount: result.amount, qr: await generateQrCodeDataUrl(result.url) }, { headers: { "cache-control": "no-store" } });
});
