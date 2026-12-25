-- W6 Task 5: tax on top of an invoice, and the kitchen's tax number outside India. Additive: existing invoices keep taxExtra false, so their pages never change.
-- AlterTable
ALTER TABLE "invoice" ADD COLUMN     "businessTaxLabel" TEXT,
ADD COLUMN     "businessTaxNumber" TEXT,
ADD COLUMN     "locationName" TEXT,
ADD COLUMN     "taxExtra" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxLines" JSONB NOT NULL DEFAULT '[]';
