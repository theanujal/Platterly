-- Worldwide W9 Task 5: the export wording and LUT number printed on plan invoices to businesses abroad, set on Ops's Billing page.
-- Additive: two empty text columns, no backfill. India's invoices never print them.
ALTER TABLE "platform_billing_profile" ADD COLUMN "exportNote" TEXT;
ALTER TABLE "platform_billing_profile" ADD COLUMN "lutNumber" TEXT;
