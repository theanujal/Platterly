import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { receiveStock } from "@/modules/purchasing/purchase-order";
import { mobileRoute, refused } from "@/modules/mobile-api/route";
import { ownOrder } from "@/modules/mobile-api/purchasing";

export const dynamic = "force-dynamic";

const asDate = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00.000Z`) : new Date(Number.NaN));
const text = (value: unknown) => (typeof value === "string" ? value : "");

/**
 * Receive stock, as the web's Receive drawer: `{ idempotencyKey, receivedDate, invoiceNumber, notes, lines: [{ itemId, quantity, unitCost, costNote,
 * extraReason, expiryDate, lotNumber }] }` (dates YYYY-MM-DD). Books the price paid, so it also needs the supplierCosts key; `receiveStock` checks the rest.
 */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  await requireSensitive("supplierCosts", organizationId);
  await ownOrder(organizationId, session.user.id, id);
  const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const lines = Array.isArray(body.lines) ? (body.lines as Record<string, unknown>[]) : [];
  try {
    const result = await receiveStock(
      organizationId,
      id,
      {
        idempotencyKey: text(body.idempotencyKey),
        receivedDate: asDate(body.receivedDate),
        invoiceNumber: text(body.invoiceNumber),
        notes: text(body.notes),
        lines: lines.map((l) => ({ itemId: text(l?.itemId), quantity: Number(l?.quantity), unitCost: Number(l?.unitCost), costNote: text(l?.costNote), extraReason: text(l?.extraReason), expiryDate: l?.expiryDate ? asDate(l.expiryDate) : null, lotNumber: text(l?.lotNumber) })),
      },
      session.user.id,
    );
    return Response.json({ status: result.status, duplicate: result.duplicate }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    return refused(error);
  }
});
