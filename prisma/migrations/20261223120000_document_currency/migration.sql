-- W4 Task 3: each money document keeps the currency it was made in. Additive: existing rows (all Indian) read INR.
-- AlterTable
ALTER TABLE "invoice" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "payment" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "purchase_order" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR';

-- AlterTable
ALTER TABLE "quotation" ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR';
