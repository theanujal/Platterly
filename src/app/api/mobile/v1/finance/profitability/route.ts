import { hasPermission, requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { listProfitability } from "@/modules/expenses/expense";
import { toIsoDate } from "@/modules/expenses/date-range";
import { orderPageMode } from "@/modules/menu-approvals/page-access";
import { rangeForApp, rangeFromUrl } from "@/modules/mobile-api/finance";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web Finance › Profitability page, view only: the same checks (expenses:view, then the profitability key), rows and totals. */
export const GET = mobileRoute(async (request: Request) => {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ expenses: ["view"] }, organizationId);
  await requireSensitive("profitability", organizationId);
  const range = await rangeFromUrl(request, organizationId);
  const [rows, editOrders, approveMenus, viewOrders] = await Promise.all([
    listProfitability(organizationId, range),
    hasPermission({ orders: ["edit"] }, organizationId),
    hasPermission({ menus: ["approve"] }, organizationId),
    hasPermission({ orders: ["view"] }, organizationId),
  ]);
  // As the web page adds them up (profitability/page.tsx).
  const revenue = rows.reduce((s, r) => s + r.revenue, 0);
  const cost = rows.reduce((s, r) => s + r.totalCost, 0);
  const profit = revenue - cost;
  return Response.json(
    {
      range: rangeForApp(range),
      totals: { revenue, cost, profit, marginPercent: revenue > 0 ? Math.round((profit / revenue) * 10000) / 100 : null },
      // The app's order page (read-only) lets in anyone whose web order page mode is not "none".
      can: { openOrders: orderPageMode({ editOrders, approveMenus, viewOrders }) !== "none" },
      orders: rows.map((r) => ({
        orderId: r.orderId,
        orderNumber: r.orderNumber,
        customerName: r.customerName,
        eventDate: toIsoDate(r.eventStartDate),
        eventTypeName: r.eventTypeName,
        venue: r.venue,
        expenseCount: r.expenseCount,
        revenue: r.revenue,
        totalCost: r.totalCost,
        profit: r.profit,
        marginPercent: r.marginPercent,
        foodCostPercent: r.foodCostPercent,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
