-- #220: a deleted order is marked and kept. Additive: both columns are nullable, and null means not deleted.
-- AlterTable
ALTER TABLE "order" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedByUserId" TEXT;
