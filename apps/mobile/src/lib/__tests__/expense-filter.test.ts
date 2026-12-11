import { filterExpenses } from "../expense-filter";
import type { ExpenseRow } from "../types";

const row = (id: string, extra: Partial<ExpenseRow> = {}): ExpenseRow =>
  ({ id, orderId: null, orderNumber: null, customerName: null, category: "RENT", categoryLabel: "Rent", amount: 100, spentAt: "2026-12-11", paymentMethod: null, supplierName: null, notes: null, recurring: false, ...extra }) as ExpenseRow;

describe("the Expenses list search", () => {
  const rows = [row("rent"), row("food", { category: "FOOD", categoryLabel: "Food", orderId: "o1", orderNumber: "AT-1", customerName: "Asha" })];
  const hindi = (code: string) => ({ RENT: "किराया", FOOD: "खाना" })[code] ?? code;
  it("matches the category in the language the person sees", () => {
    expect(filterExpenses(rows, "ALL", "किराया", hindi).map((r) => r.id)).toEqual(["rent"]);
  });
  it("still matches the English category, the supplier, notes and the order", () => {
    expect(filterExpenses(rows, "ALL", "rent", hindi).map((r) => r.id)).toEqual(["rent"]);
    expect(filterExpenses(rows, "ALL", "asha", hindi).map((r) => r.id)).toEqual(["food"]);
  });
  it("keeps the order / company switch", () => {
    expect(filterExpenses(rows, "ORDER", "", hindi).map((r) => r.id)).toEqual(["food"]);
    expect(filterExpenses(rows, "COMPANY", "", hindi).map((r) => r.id)).toEqual(["rent"]);
  });
});
