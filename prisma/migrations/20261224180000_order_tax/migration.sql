-- W6 Task 3: tax on top of an order or quotation. Additive: existing rows keep taxExtra false, so their totals never move.
-- AlterTable
ALTER TABLE "order" ADD COLUMN     "taxExtra" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxLines" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "taxOff" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "quotation" ADD COLUMN     "taxExtra" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxLines" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "taxOff" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0;
