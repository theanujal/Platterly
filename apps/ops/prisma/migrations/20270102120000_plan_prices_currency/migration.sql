-- Worldwide W9 + W10: a plan's prices abroad, the currency of each payment and Razorpay plan, and each payment's rupee value.
-- Additive: one new table, three columns with defaults, one nullable column. Every existing row is India (INR), as today.
-- The only backfill: "inrTotal" = "total" for existing payments, which are all in rupees.
CREATE TABLE "plan_price" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "priceMonthly" DECIMAL(10,2) NOT NULL,
    "priceAnnual" DECIMAL(10,2),
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "plan_price_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "plan_price_planId_currency_key" ON "plan_price"("planId", "currency");
ALTER TABLE "plan_price" ADD CONSTRAINT "plan_price_planId_fkey" FOREIGN KEY ("planId") REFERENCES "plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "subscription_payment" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR';
ALTER TABLE "subscription_payment" ADD COLUMN "inrTotal" DECIMAL(10,2);
UPDATE "subscription_payment" SET "inrTotal" = "total";

ALTER TABLE "razorpay_plan" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR';
DROP INDEX "razorpay_plan_planId_amountPaise_key";
CREATE UNIQUE INDEX "razorpay_plan_planId_currency_amountPaise_key" ON "razorpay_plan"("planId", "currency", "amountPaise");
