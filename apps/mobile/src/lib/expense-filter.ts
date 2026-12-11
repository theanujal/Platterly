import type { ExpenseRow } from "./types";

export type ExpenseKind = "ALL" | "ORDER" | "COMPANY";

/** The Expenses list's switch and search. The search matches the category as the person sees it (their language) and as the server names it. */
export function filterExpenses(rows: ExpenseRow[], kind: ExpenseKind, search: string, categoryText: (code: string) => string): ExpenseRow[] {
  const q = search.trim().toLowerCase();
  return rows.filter((r) => {
    if (kind === "ORDER" && !r.orderId) return false;
    if (kind === "COMPANY" && r.orderId) return false;
    const order = r.orderNumber ? `${r.orderNumber} ${r.customerName ?? ""}` : null;
    return !q || [categoryText(r.category), r.categoryLabel, r.supplierName, r.notes, order].some((v) => v?.toLowerCase().includes(q));
  });
}
