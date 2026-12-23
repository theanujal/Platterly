-- Worldwide W3b: the identity database itself defaults to UTC, like catering and Ops since W0. The app's pool already forces UTC (identity-db.ts).
-- Every identity column is a timestamptz, so stored instants do not change; only plain connections (scripts, psql, identity:migrate) now print and cast in UTC.
-- Applies to new connections only; changes no rows. Needs the database owner (platterly_platform_app on live; check before the deploy).
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC'); END $$;
