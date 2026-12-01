import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { assertPurchaseOrderAtMyLocationById } from "@/modules/locations/active-location";

/** Helpers shared by the app's purchasing routes (route files may export only their handlers). */

/** Another business's or a made-up id is a 404 (not the shared change's 422), and so is an order at another location. */
export async function ownOrder(organizationId: string, userId: string, id: string) {
  if ((await prisma.purchaseOrder.count({ where: { id, organizationId } })) === 0) notFound();
  await assertPurchaseOrderAtMyLocationById(organizationId, userId, id);
}

/** The order form's body, typed: anything missing or of the wrong kind becomes a value the shared checks refuse. */
export function orderInput(body: unknown) {
  const b = (body ?? {}) as { supplierId?: unknown; notes?: unknown; items?: unknown };
  const items = Array.isArray(b.items) ? b.items : [];
  return {
    supplierId: typeof b.supplierId === "string" ? b.supplierId : "",
    notes: typeof b.notes === "string" ? b.notes : "",
    items: items.map((i: { inventoryId?: unknown; quantity?: unknown }) => ({ inventoryId: typeof i?.inventoryId === "string" ? i.inventoryId : "", quantity: Number(i?.quantity) })),
  };
}
