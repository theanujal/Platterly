-- Worldwide W7: the country a person picks at sign-up, so the business made for them starts in that country.
-- Additive: one nullable column, no backfill. Everyone who signed up before stays empty, and an empty country means India.
alter table "user" add column "country" text;
