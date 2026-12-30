-- Worldwide W7: where a business is, picked by its first Admin at sign-up and sent to the product with organisation.link.
-- Additive: one column with a default, no backfill. Every existing business is India, as today.
ALTER TABLE "organisations" ADD COLUMN "country" TEXT NOT NULL DEFAULT 'IN';
