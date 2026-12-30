-- Worldwide W7: where a business is and its time zone, sent by the product; renewal reminders count days in that zone.
-- Additive: two columns with defaults, no backfill. Every existing business is India, as today.
ALTER TABLE "business" ADD COLUMN "countryCode" TEXT NOT NULL DEFAULT 'IN';
ALTER TABLE "business" ADD COLUMN "timeZone" TEXT NOT NULL DEFAULT 'Asia/Kolkata';
