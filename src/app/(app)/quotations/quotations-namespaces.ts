/**
 * The catalogs the quotation pages' client components read, on top of the shared client ones (`AreaIntl` in `quotations/layout.tsx`).
 * The quotation form reuses the order form's words, so the whole `orders` catalog rides along (Sharath, 2026-12-15, decision 1).
 */
export const QUOTATIONS_NAMESPACES = ["quotations", "quotationStatus", "orders", "orderKind", "menuPlanner", "mealType", "allergens"] as const;
