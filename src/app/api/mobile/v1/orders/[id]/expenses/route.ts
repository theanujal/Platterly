import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, requireActiveOrganization, requirePermission, sensitiveAccess } from "@/lib/auth/require-session";
import { assertOrderAtMyLocation } from "@/modules/locations/active-location";
import { orderPageMode } from "@/modules/menu-approvals/page-access";
import { listOrderExpenses } from "@/modules/expenses/expense";
import { computeProfitability, EXPENSE_CATEGORY_LABEL } from "@/modules/expenses/profitability";
import { toIsoDate } from "@/modules/expenses/date-range";
import { orderStockCostTotals } from "@/modules/inventory/batches";
import { netTotal } from "@/modules/orders/order-tax";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * The web order page's Expenses & Profitability card, view only. The web shows it only on the full (edit) order page and with expenses:view;
 * the profit figures only with the profitability key. Then the location (404) and the order itself (404), as the app's order route.
 */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  const [editOrders, approveMenus, viewOrders] = await Promise.all([
    hasPermission({ orders: ["edit"] }, organizationId),
    hasPermission({ menus: ["approve"] }, organizationId),
    hasPermission({ orders: ["view"] }, organizationId),
  ]);
  if (orderPageMode({ editOrders, approveMenus, viewOrders }) !== "edit") await requirePermission({ orders: ["edit"] }, organizationId);
  await requirePermission({ expenses: ["view"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const [order, expenses, stock, keys] = await Promise.all([
    prisma.order.findFirst({ where: { id, organizationId }, select: { total: true, taxTotal: true } }),
    listOrderExpenses(organizationId, id),
    orderStockCostTotals([id]),
    sensitiveAccess(organizationId),
  ]);
  if (!order) notFound();
  const rows = expenses.map((e) => ({ category: e.category, amount: Number(e.amount) }));
  return Response.json(
    {
      profitability: keys.profitability ? computeProfitability(netTotal(order), rows, stock.get(id)?.cost ?? 0) : null,
      expenses: expenses.map((e) => ({
        id: e.id,
        category: e.category,
        categoryLabel: EXPENSE_CATEGORY_LABEL[e.category],
        amount: Number(e.amount),
        spentAt: toIsoDate(e.spentAt),
        paymentMethod: e.paymentMethod,
        supplierName: e.supplierName,
        notes: e.notes,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
