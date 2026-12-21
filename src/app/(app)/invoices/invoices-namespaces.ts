/**
 * The payment pieces (panel, dialogs, badges, Create Invoice, Download invoice) sit on the order pages too, so their words ride with
 * `ORDERS_NAMESPACES` as well (Sharath, 2026-12-22, decision 1).
 */
export const PAYMENTS_NAMESPACES = ["payments", "paymentType", "paymentMethod"] as const;

/** The catalogs the invoice and Finance pages' client components read, on top of the shared client ones (`AreaIntl` in their layouts). */
export const INVOICES_NAMESPACES = ["invoices", ...PAYMENTS_NAMESPACES] as const;
