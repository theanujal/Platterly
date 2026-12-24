# Production Checklist

| Item | Check |
|---|---|
| Env: DATABASE_URL, BETTER_AUTH_SECRET, PAYMENT_SECRETS_KEY (32-byte), CRON_SECRET, Razorpay platform keys, mail keys | Set; none committed |
| `prisma migrate deploy` | Run before start |
| Cron: `/api/cron/daily` with CRON_SECRET | Scheduled every minute (webhook retries) |
| Razorpay webhooks | Per-kitchen and platform URLs configured, amount check on capture |
| TLS/Cloudflare/Nginx | https only; wildcard host for catering subdomain |
| Rate limiting | In-memory, single instance only |
| Backups | Postgres daily + restore drill |
| Monitoring | Sentry DSN; log review |
| WhatsApp | Not implemented (Pending) |
| Ops link: `OPS_BASE_URL`, `OPS_EVENT_SECRET`, `OPS_COMMAND_SECRETS`, `OPS_PRODUCT_KEY` | Set from the ops registry (Products); ops `OPS_SECRETS_KEY` set and never changed; link off if unset |
| Ops app (`apps/ops`) | Own database and `prisma migrate deploy`; `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`; Nginx routes `ops.platterly.in` to it; staff created with `npm run ops:create-staff` |
| Cron for the ops link | Same `/api/cron/daily` job; every minute or two so events are retried and a first catch-up drains (50 per run) |
| Billing cutover (`OPS_BILLING=1`) | Only after: catering backup, `ops:import-catering` dry run then `--apply` (raises ops invoice sequence), ops `RAZORPAY_*` + webhook `/api/webhooks/razorpay`, ops cron every minute or two, then a real sign-up and payment check. Roll back by unsetting it. |
| Marketing site publish (`docs/site-publish.md`) | Ops `SITE_SECRET` + `SITE_DEPLOY_HOOK_URL`; the hook (`scripts/site-deploy-hook.mjs`) running on the VPS with the same secret; Nginx root `.../current`; `npm run ops:import-site -- --apply` once before the first Publish |
| Website pictures (`docs/site-publish.md`) | Ops `SITE_MEDIA_DIR` on a persistent, backed-up folder; included in the Postgres backup routine |
| Duplicate-name check (before migrate) | `psql "$DATABASE_URL" -f scripts/pre-migrate-duplicate-check.sql` must return no rows for food items and inventory, else `migrate deploy` fails on the unique indexes |
| Real email | `MAIL_GUARD=off` in `catering.env`, `ops.env` and `platform.env` at go-live (`docs/go-live-order.md` step 6b); it is ON by default, so real email goes only to the allowed address until then. `deploy.sh` logs which it is |
| Platform link | Caterly registered with the Platform (step 3c) and `PLATFORM_COMMAND_SECRETS` + `PLATFORM_ANSWER_SECRET` in `catering.env`; `deploy.sh catering` refuses without them |
| Migration order | Platform first (`deploy.sh platform`), then Ops (`prisma migrate deploy` in `apps/ops`), then catering `prisma migrate deploy` (includes `library_candidates`, food item and inventory unique names, catalogs); the same order as `docs/go-live-order.md` |
| Databases default to UTC (catering + Ops migration `20261220120000_database_utc`) | Before migrate, check the owner (read-only): `psql "$DATABASE_URL" -c "select datname, pg_get_userbyid(datdba) from pg_database;"`. The migration runs `ALTER DATABASE ... SET timezone TO 'UTC'`, which needs the database owner. If the app user is not the owner, the migration fails, even when the setting is already UTC. In that case, run that `ALTER DATABASE` as `postgres`, then `npx prisma migrate resolve --applied 20261220120000_database_utc`, then `migrate deploy`. After the deploy, a fresh `psql` session shows `show timezone;` = `UTC` on both. The Platform and identity databases follow in the next row (worldwide W3b) |
| Platform + identity databases default to UTC (Platform migration `20261223120000_database_utc`, identity `0019_database_utc.sql`) | Before `deploy.sh platform`, check the owner (read-only): `psql "$DATABASE_URL" -c "select datname, pg_get_userbyid(datdba) from pg_database where datname in ('platterly_platform','platterly_identity');"` must show `platterly_platform_app` for both. Both migrations run `ALTER DATABASE ... SET timezone TO 'UTC'`, which needs the owner. If the app user is not the owner, run that `ALTER DATABASE` as `postgres` on each database, then mark both applied: `npx prisma migrate resolve --applied 20261223120000_database_utc` (Platform) and, on the identity database, `insert into identity_migrations (name, checksum) values ('0019_database_utc.sql', '<sha256>');` where `<sha256>` is `shasum -a 256 apps/platform/identity/migrations/0019_database_utc.sql` (hex, first field). No stored time changes: every column on both is `timestamptz` (checked on the 14 Dec live backup). After the deploy, a fresh `psql` session shows `show timezone;` = `UTC` on both |
| Master catalogs | `npm run db:seed-catalog` after the catering migration (529 dishes, 335 ingredients); safe to repeat |
| Library review cron | `/api/cron/daily` runs the nightly scan (once a day); Ops `/api/cron` pulls candidates every 30 minutes; both need their cron secrets |
| Library categories and photos | Migrations `library_categories` (seeds the category list from the standard 10 plus any category library dishes use) and `menu_item_image_source_backfill` ship with the catering migrate; `npm run db:seed-catalog` adds catalog categories. `LIBRARY_PHOTO_MIN_KITCHENS` (default 1) sets how many kitchens' own photos make a photo candidate; uploaded files live under `public/uploads/library/` (include in backups; with R2 later, the storage driver needs `read`) |
| Document currency (catering migration `20261223120000_document_currency`) | Ships with the catering `prisma migrate deploy`. Additive: adds `currency` (default `INR`) to invoices, payments, quotations and purchase orders. No backfill and no new setting |
