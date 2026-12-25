-- W6b: allergens, dietary labels and guests' needs. Additive: every column is nullable or has a default, and null means nothing was filled in.
-- AlterTable
ALTER TABLE "add_on" ADD COLUMN     "allergens" JSONB,
ADD COLUMN     "allergensConfirmed" JSONB,
ADD COLUMN     "allergensConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "allergensConfirmedByUserId" TEXT,
ADD COLUMN     "dietaryLabels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "inventory" ADD COLUMN     "allergens" JSONB,
ADD COLUMN     "allergensCheckedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "menu_item" ADD COLUMN     "allergens" JSONB,
ADD COLUMN     "allergensConfirmed" JSONB,
ADD COLUMN     "allergensConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "allergensConfirmedByUserId" TEXT,
ADD COLUMN     "dietaryLabels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "order" ADD COLUMN     "guestNeeds" JSONB,
ADD COLUMN     "guestNeedsUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "quotation" ADD COLUMN     "guestNeeds" JSONB;

-- AlterTable
ALTER TABLE "system_ingredient" ADD COLUMN     "allergens" JSONB;

