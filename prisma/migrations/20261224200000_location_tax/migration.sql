-- W6 Task 7: a location's own address, tax number and tax rates. Additive: all empty, which means the kitchen's own, so nothing changes.
-- AlterTable
ALTER TABLE "kitchen" ADD COLUMN     "addressLine1" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "taxLines" JSONB,
ADD COLUMN     "taxNumber" TEXT;
