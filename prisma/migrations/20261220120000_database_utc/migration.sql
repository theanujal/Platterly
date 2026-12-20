-- Worldwide step 0: the database itself defaults to UTC. The app already forces UTC on every connection (src/lib/db.ts), so the app sees no change.
-- Scripts, psql and `prisma migrate deploy` open plain connections; on an India-time database they stamped now() 5 h 30 min late into timestamp columns.
-- Applies to new connections only; changes no rows. Needs the database owner (check on live before the deploy).
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC'); END $$;
