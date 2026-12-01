import { hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listInventoryItems } from "@/modules/inventory/inventory";
import { expiryByItem } from "@/modules/inventory/batches";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * The web inventory page's alerts for the active location: Out of Stock and Low Stock (at or below the item's alert), and the expiry banner
 * (expired stock, expiring within 7 days; only items that track expiry). Worst first. No costs.
 */
/** Worst first: expired 0, out of stock 1, low 2, expiring soon 3. */
const worst = (a: { level: string | null; expiry: string | null }) => (a.expiry === "expired" ? 0 : a.level === "out" ? 1 : a.level === "low" ? 2 : 3);

export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const items = await listInventoryItems(organizationId, locationId);
  const [expiry, reorder] = await Promise.all([expiryByItem(organizationId, items.map((i) => i.id)), hasPermission({ inventory: ["create"] }, organizationId)]);
  const alerts = items
    .map((i) => {
      const stock = Number(i.stockCount);
      const threshold = i.lowStockThreshold === null ? null : Number(i.lowStockThreshold);
      const e = expiry.get(i.id);
      const level = stock <= 0 ? "out" : threshold !== null && stock <= threshold ? "low" : null;
      const dated = e?.expired ? "expired" : e?.expiringSoon ? "soon" : null;
      return { id: i.id, name: i.name, unit: i.unit, stock, threshold, level, expiry: dated, earliestExpiry: e?.earliest ? e.earliest.toISOString().slice(0, 10) : null };
    })
    .filter((a) => a.level || a.expiry)
    .sort((a, b) => worst(a) - worst(b) || a.name.localeCompare(b.name));
  return Response.json({ can: { reorder }, items: alerts }, { headers: { "cache-control": "no-store" } });
});
