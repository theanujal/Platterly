import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { listExpenses } from "@/modules/expenses/expense";
import { generateDueRecurringExpenses } from "@/modules/expenses/recurring";
import { EXPENSE_CATEGORY_LABEL } from "@/modules/expenses/profitability";
import { toIsoDate } from "@/modules/expenses/date-range";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The web Finance › Expenses list, view only: no receipt files, no supplier ids, no schedule details. No date range (the web page has none). */
export const GET = mobileRoute(async () => {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ expenses: ["view"] }, organizationId);
  // As the web page: no background scheduler yet, so book the recurring expenses that have fallen due before listing.
  await generateDueRecurringExpenses(organizationId);
  const rows = await listExpenses(organizationId);
  const order = rows.filter((r) => r.orderId).reduce((s, r) => s + r.amount, 0);
  const company = rows.filter((r) => !r.orderId).reduce((s, r) => s + r.amount, 0);
  return Response.json(
    {
      totals: { order, company, all: order + company },
      expenses: rows.map((e) => ({
        id: e.id,
        orderId: e.orderId,
        orderNumber: e.orderNumber,
        customerName: e.customerName,
        category: e.category,
        categoryLabel: EXPENSE_CATEGORY_LABEL[e.category],
        amount: e.amount,
        spentAt: toIsoDate(e.spentAt),
        paymentMethod: e.paymentMethod,
        supplierName: e.supplierName,
        notes: e.notes,
        recurring: e.recurringExpenseId !== null,
      })),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
