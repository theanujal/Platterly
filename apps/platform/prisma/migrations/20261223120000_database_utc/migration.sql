-- Worldwide W3b: the Platform database itself defaults to UTC, like catering and Ops since W0. The app already forces UTC on every connection (src/lib/db.ts).
-- Every column is a timestamptz, so stored instants do not change; only plain connections (scripts, psql, `prisma migrate deploy`) now print and cast in UTC.
-- Applies to new connections only; changes no rows. Needs the database owner (platterly_platform_app on live; check before the deploy).
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC'); END $$;
