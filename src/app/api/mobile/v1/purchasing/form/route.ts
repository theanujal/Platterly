import { hasPermission, requireActiveOrganization } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listSupplierOptions, listSupplierProductMap } from "@/modules/suppliers/supplier";
import { listInventoryItems } from "@/modules/inventory/inventory";
import { suggestReorder } from "@/modules/purchasing/purchase-order";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * What the order form needs, as the web's New order and Edit pages load it: active suppliers, the location's items, which items each supplier
 * provides (Products Supplied), with `?from=low-stock` the Reorder low stock suggestions, and with `?supplier=` an edited draft's supplier even if inactive. Needs inventory:create or inventory:edit.
 */
export const GET = mobileRoute(async (request: Request) => {
  const { session, organizationId } = await requireActiveOrganization();
  const [create, edit] = await Promise.all([hasPermission({ inventory: ["create"] }, organizationId), hasPermission({ inventory: ["edit"] }, organizationId)]);
  if (!create && !edit) return mobileError(403, "forbidden", "You can't do this.");
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const query = new URL(request.url).searchParams;
  const lowStock = query.get("from") === "low-stock";
  const [suppliers, items, supplierProducts, suggested] = await Promise.all([
    listSupplierOptions(organizationId, query.get("supplier")),
    listInventoryItems(organizationId, locationId),
    listSupplierProductMap(organizationId),
    lowStock ? suggestReorder(organizationId, locationId) : Promise.resolve([]),
  ]);
  return Response.json(
    {
      suppliers: suppliers.map((s) => ({ id: s.id, name: s.name })),
      items: items.map((i) => ({ id: i.id, name: i.name, unit: i.unit })),
      supplierProducts,
      suggested: suggested.map((s) => ({ inventoryId: s.id, quantity: s.suggested })),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
