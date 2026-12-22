-- CreateEnum
CREATE TYPE "MeasurementSystem" AS ENUM ('METRIC', 'US_CUSTOMARY');

-- AlterTable
ALTER TABLE "organization" ADD COLUMN     "countryCode" TEXT NOT NULL DEFAULT 'IN',
ADD COLUMN     "currency" TEXT NOT NULL DEFAULT 'INR',
ADD COLUMN     "measurementSystem" "MeasurementSystem" NOT NULL DEFAULT 'METRIC';

