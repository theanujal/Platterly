import "server-only";
import { prisma } from "@/lib/db";
import { hasPermission, sensitiveAccess } from "@/lib/auth/require-session";
import { resolveRange, toIsoDate } from "@/modules/expenses/date-range";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { getActiveLocation } from "@/modules/locations/active-location";
import { orderPageMode } from "@/modules/menu-approvals/page-access";
import { allowedReportTabs } from "@/modules/reports/tabs";

/** The web pages' range (`?range=` preset, or `?from=` and `?to=`), read from the app's request URL with the same `resolveRange`; presets count from the kitchen's today. */
export async function rangeFromUrl(request: Request, organizationId: string) {
  const params = new URL(request.url).searchParams;
  return resolveRange({ range: params.get("range") ?? undefined, from: params.get("from") ?? undefined, to: params.get("to") ?? undefined }, todayStartInZone(new Date(), await getTenantTimeZone(organizationId)));
}

/** The range as the app shows it back: the preset, and the calendar dates (or null for an open end). */
export const rangeForApp = (range: Awaited<ReturnType<typeof rangeFromUrl>>) => ({ preset: range.preset, from: range.from ? toIsoDate(range.from) : null, to: range.to ? toIsoDate(range.to) : null });

/**
 * What the web Reports page lets this person open (reports/page.tsx): the tabs from `allowedReportTabs`, the Storefront recent-visitor list
 * (IP addresses: `tenant:view`), and whether an order row may open the app's order page (its mode is not "none").
 */
export async function reportAccess(organizationId: string) {
  const [canInventory, canFinance, recent, editOrders, approveMenus, viewOrders, keys] = await Promise.all([
    hasPermission({ inventory: ["view"] }, organizationId),
    hasPermission({ expenses: ["view"] }, organizationId),
    hasPermission({ tenant: ["view"] }, organizationId),
    hasPermission({ orders: ["edit"] }, organizationId),
    hasPermission({ menus: ["approve"] }, organizationId),
    hasPermission({ orders: ["view"] }, organizationId),
    sensitiveAccess(organizationId),
  ]);
  return {
    tabs: allowedReportTabs({ inventory: canInventory, expenses: canFinance, financialReports: keys.financialReports, supplierCosts: keys.supplierCosts }),
    recent,
    openOrders: orderPageMode({ editOrders, approveMenus, viewOrders }) !== "none",
  };
}

/** The active location's name when the person is looking at one location (the web page's "Showing X only" note), else null. */
export async function activeLocationName(organizationId: string, userId: string) {
  const { locationId } = await getActiveLocation(organizationId, userId);
  const location = locationId ? await prisma.kitchen.findFirst({ where: { id: locationId, organizationId }, select: { name: true } }) : null;
  return { locationId, name: location?.name ?? null };
}
