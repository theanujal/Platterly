# invoices

Owning chunk: Chunk 14 — Billing, Invoicing & Payments.

- `invoice.ts` — `generateInvoiceFromOrder` (lines from the order's own price rules; with the tax on top they always total the order total), `setInvoiceTax` ("Charge tax" on an unsent invoice: the order and the invoice change together), numbering (INV-0001 / RCT-0001 per kitchen), status sync from confirmed payments.
- `invoice-status.ts` — client-safe status rules (Overdue is derived from the due date, never stored) and the inclusive-GST split. Only an order from before W6 (`taxExtra` false) has GST inside its price, carved out of the total; since W6 tax is added on top and copied from the order.
- `invoice-pdf.ts` — the A4 PDF, with the kitchen's Terms & Conditions at the foot.
- `invoice-send.ts` — "Send invoice" / "Send receipt" through `notify()`. `sendInvoiceAutomatically` emails the new invoice once the kitchen hand-off has committed (queued in `afterCommit`), only when the customer has an email and Settings -> Email keeps the Invoice message on; otherwise it stays a Draft for a manual send.

Credit notes are not built yet (Estimate is the existing Quotation).
