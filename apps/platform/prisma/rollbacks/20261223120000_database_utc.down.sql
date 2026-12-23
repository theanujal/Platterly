-- Rolls back 20261223120000_database_utc: the database goes back to the server's own time zone for new connections. Changes no rows.
DO $$ BEGIN EXECUTE format('ALTER DATABASE %I RESET timezone', current_database()); END $$;
