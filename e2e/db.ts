import "dotenv/config";
import { Pool } from "pg";
import { DEFAULT_TIME_ZONE } from "../src/lib/time/timezone";
import { MATRIX_MODULES } from "../src/lib/auth/role-matrix";

/**
 * Chunk 4 — Playwright's default TS loader compiles everything as CommonJS
 * (no "type": "module" in package.json), but the generated Prisma client
 * (`src/generated/prisma/client.ts`) is ESM-only (`import.meta`). Vitest
 * sidesteps this via Vite's native-ESM transform; Playwright's loader has no
 * equivalent, and flipping the whole project to `"type": "module"` would
 * touch Next.js/ESLint/Prisma config far beyond this test file's scope. So
 * E2E specs talk to Postgres directly via `pg` (already a project
 * dependency) instead of importing `@/lib/db`.
 */
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

/**
 * The central identity database holds the test person too (Caterly signs everyone in through it). Removed when `IDENTITY_DATABASE_URL` is given (pass only that
 * one variable: `source ~/.platterly/f4dev/env.sh` would also point DATABASE_URL at the Platform's database). Best effort; the Platform's cleanup script
 * handles anything left (`node scripts/clean-test-people.mjs --apply`, only for @auth.test addresses).
 */
let identityPool: Pool | null = null;
/** Returns the removed central ids: they are the `subject` of the person's platform_pending_member rows. */
async function removeFromIdentity(email: string): Promise<string[]> {
  if (!process.env.IDENTITY_DATABASE_URL) return [];
  identityPool ??= new Pool({ connectionString: process.env.IDENTITY_DATABASE_URL, max: 1 });
  const result = await identityPool.query<{ id: string }>('DELETE FROM "user" WHERE email = $1 RETURNING id', [email]).catch(() => null);
  return result?.rows.map((row) => row.id) ?? [];
}

export async function cleanupOnboardingTestUser(email: string): Promise<void> {
  const centralIds = await removeFromIdentity(email);
  const { rows: userRows } = await pool.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  const user = userRows[0];
  // A kitchen the Platform made at sign-up (`organisation.link`) has no member until the person joins it: the person is parked in
  // platform_pending_member by their central subject. Tests often end before that, which left member-less kitchens behind (2026-12-05).
  // The subject comes from the Caterly link (`account`) and from the identity row: a refused sign-in never makes the link (2026-12-08).
  const { rows: linkRows } = user
    ? await pool.query<{ accountId: string }>(`SELECT "accountId" FROM account WHERE "providerId" = 'platterly' AND "userId" = $1`, [user.id])
    : { rows: [] };
  const subjects = [...new Set([...centralIds, ...linkRows.map((row) => row.accountId)])];
  const { rows: pendingRows } = await pool.query<{ organizationId: string }>(
    `SELECT o.id AS "organizationId" FROM platform_pending_member p JOIN organization o ON o."businessId" = p."businessId" WHERE p.subject = ANY($1) AND p.role = 'owner'`,
    [subjects],
  );
  await pool.query("DELETE FROM platform_pending_member WHERE subject = ANY($1)", [subjects]);
  if (!user) {
    await deleteOrganizations(pendingRows.map((row) => row.organizationId));
    return;
  }

  const { rows: memberRows } = await pool.query<{ organizationId: string }>(
    'SELECT "organizationId" FROM member WHERE "userId" = $1',
    [user.id],
  );
  await deleteOrganizations([...new Set([...memberRows, ...pendingRows].map((row) => row.organizationId))]);
  await pool.query('DELETE FROM session WHERE "userId" = $1', [user.id]);
  await pool.query('DELETE FROM account WHERE "userId" = $1', [user.id]);
  await pool.query('DELETE FROM "user" WHERE id = $1', [user.id]);
}

/** The country, currency and time zone of the kitchen this person belongs to (W7 sign-up country). Time zone null = the India default. */
export async function kitchenCountryOf(email: string): Promise<{ countryCode: string; currency: string; timeZone: string | null } | undefined> {
  const { rows } = await pool.query<{ countryCode: string; currency: string; timeZone: string | null }>(
    `SELECT o."countryCode", o.currency, (SELECT s.value #>> '{}' FROM tenant_setting s WHERE s."organizationId" = o.id AND s.key = 'timezone') AS "timeZone"
       FROM organization o JOIN member m ON m."organizationId" = o.id JOIN "user" u ON u.id = m."userId" WHERE u.email = $1`,
    [email],
  );
  return rows[0];
}

/** Deletes kitchens with everything in them, in the order the Restrict foreign keys need. */
export async function deleteOrganizations(orgIds: string[]): Promise<void> {
  if (orgIds.length > 0) {
    // Chunk 9 — `event` cascades its own `event_required_inventory` rows,
    // but Postgres gives no ordering guarantee between sibling cascade
    // paths off `organization` (event->event_required_inventory vs.
    // organization->inventory directly) within one DELETE's cascade
    // execution — deleting `event` explicitly first, before `organization`,
    // avoids `event_required_inventory`'s onDelete: Restrict on inventoryId
    // ever firing against a row that's about to cascade away anyway.
    // Chunk 18 — recipe_ingredient is onDelete: Restrict to inventory; same hazard.
    // Chunk 18.3 — purchase orders and supplier payments are onDelete: Restrict to supplier / inventory.
    await pool.query('DELETE FROM staff_assignment WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM purchase_order WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM supplier_payment WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM recipe WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM event WHERE "organizationId" = ANY($1)', [orgIds]);
    // Chunk 10 — same ordering hazard: `order`.customerId is onDelete:
    // Restrict, and Postgres gives no guarantee it resolves organization's
    // cascade into `order` before its cascade into `customer`. `order` is
    // also a reserved SQL keyword, hence the quoting.
    // Chunk 14 — payment, invoice and payment_link are onDelete: Restrict to `order`.
    await pool.query('DELETE FROM payment WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM invoice WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM payment_link WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM "order" WHERE "organizationId" = ANY($1)', [orgIds]);
    // Chunk 10 Group 10.1 — same hazard again: quotation.customerId is also
    // onDelete: Restrict.
    await pool.query('DELETE FROM quotation WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM audit_log WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM subscription_payment WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM subscription WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM member WHERE "organizationId" = ANY($1)', [orgIds]);
    await pool.query('DELETE FROM organization WHERE id = ANY($1)', [orgIds]);
  }
}

export async function getTrialSubscriptionStatus(email: string): Promise<string | null> {
  const { rows: userRows } = await pool.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  const user = userRows[0];
  if (!user) return null;

  const { rows: memberRows } = await pool.query<{ organizationId: string }>(
    'SELECT "organizationId" FROM member WHERE "userId" = $1',
    [user.id],
  );
  const orgId = memberRows[0]?.organizationId;
  if (!orgId) return null;

  const { rows: subRows } = await pool.query<{ status: string }>(
    'SELECT status FROM subscription WHERE "organizationId" = $1',
    [orgId],
  );
  return subRows[0]?.status ?? null;
}

/**
 * Chunk 5 — for an invited teammate, who joins the INVITER's existing
 * organization rather than getting their own. Removing only the user's own
 * rows (never the shared organization) leaves that org's cleanup to the
 * inviting owner's own `cleanupOnboardingTestUser` call.
 */
export async function cleanupInviteeUser(email: string): Promise<void> {
  await removeFromIdentity(email);
  const { rows: userRows } = await pool.query<{ id: string }>('SELECT id FROM "user" WHERE email = $1', [email]);
  const user = userRows[0];
  if (!user) return;

  await pool.query('DELETE FROM member WHERE "userId" = $1', [user.id]);
  await pool.query('DELETE FROM session WHERE "userId" = $1', [user.id]);
  await pool.query('DELETE FROM account WHERE "userId" = $1', [user.id]);
  await pool.query('DELETE FROM "user" WHERE id = $1', [user.id]);
}

/** Sets a signed-up member's role directly (the invite UI only offers the role presets one at a time). */
export async function setMemberRole(email: string, role: string): Promise<void> {
  await pool.query('UPDATE member SET role = $1 WHERE "userId" = (SELECT id FROM "user" WHERE email = $2)', [role, email]);
}

export async function getPendingInvitationId(email: string): Promise<string | null> {
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM invitation WHERE email = $1 AND status = \'pending\' ORDER BY "createdAt" DESC LIMIT 1',
    [email],
  );
  return rows[0]?.id ?? null;
}

/** How many businesses a person belongs to in Caterly (an invited teammate must belong to exactly one, the inviter's). */
export async function countMembershipsForUser(email: string): Promise<number> {
  const { rows } = await pool.query<{ n: string }>(`SELECT count(*) AS n FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1`, [email]);
  return Number(rows[0].n);
}

export async function getOrganizationNameForUser(email: string): Promise<string | null> {
  const { rows } = await pool.query<{ name: string }>(
    `SELECT o.name FROM organization o
     JOIN member m ON m."organizationId" = o.id
     JOIN "user" u ON u.id = m."userId"
     WHERE u.email = $1
     LIMIT 1`,
    [email],
  );
  return rows[0]?.name ?? null;
}

/**
 * Chunk 6 correction round — for tenants created directly via Super Admin's
 * `/super/tenants/new` form (no signup, no User/Member row involved, unlike
 * `cleanupOnboardingTestUser`).
 */
export async function cleanupTenantBySlug(slug: string): Promise<void> {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM organization WHERE slug = $1', [slug]);
  await deleteOrganizations(rows.map((row) => row.id));
}

export async function closeDbPool(): Promise<void> {
  await pool.end();
}

/**
 * Chunk 12 — pushes a tenant's unfinished storefront drafts back in time so
 * the "abandoned after 30 minutes idle" state can be exercised without
 * waiting half an hour. Prisma stores DateTime as UTC in `timestamp` (no
 * zone) columns, so "now" must be taken in UTC too — plain `now()` would use
 * the session's local zone and land hours in the future on an IST machine.
 */
export async function backdateStorefrontDrafts(slug: string, minutesAgo: number): Promise<void> {
  await pool.query(
    `UPDATE storefront_draft SET "lastActivityAt" = (now() AT TIME ZONE 'utc') - ($2 || ' minutes')::interval
     WHERE status = 'IN_PROGRESS' AND "organizationId" = (SELECT id FROM organization WHERE slug = $1)`,
    [slug, String(minutesAgo)],
  );
}

export interface CalendarFixtureOrder {
  /** "YYYY-MM-DD" */
  start: string;
  end: string;
  status?: "PENDING_REVIEW" | "AWAITING_CUSTOMER_APPROVAL" | "APPROVED" | "SENT_TO_KITCHEN" | "COMPLETED" | "CANCELLED";
  guests?: number;
}

export interface CalendarFixtureEvent {
  name: string;
  start: string;
  end: string;
  /** Index into `orders` this Event belongs to; omit for a standalone Event. */
  orderIndex?: number;
}

/**
 * Chunk 13 — seeds a signed-up tenant with a Customer, an Event Type, and
 * the given Orders/Events by raw SQL (building this many orders through the
 * UI would dwarf what the calendar spec is actually checking). Dates are
 * stored as UTC midnight, exactly like the real app's `new Date("YYYY-MM-DD")`.
 * `cleanupOnboardingTestUser` already removes all of it.
 */
export async function seedCalendarFixtures(
  email: string,
  fixtures: { orders: CalendarFixtureOrder[]; events: CalendarFixtureEvent[] },
): Promise<void> {
  const { rows } = await pool.query<{ organizationId: string }>(
    `SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1`,
    [email],
  );
  const orgId = rows[0]?.organizationId;
  if (!orgId) throw new Error(`No organization found for ${email}`);

  const customerId = crypto.randomUUID();
  const eventTypeId = crypto.randomUUID();
  await pool.query(`INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, 'Calendar Customer', '+919800000001', now())`, [customerId, orgId]);
  await pool.query(`INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'Calendar Wedding', now())`, [eventTypeId, orgId]);

  const orderIds: string[] = [];
  for (const o of fixtures.orders) {
    const id = crypto.randomUUID();
    orderIds.push(id);
    await pool.query(
      `INSERT INTO "order" (id, "organizationId", "customerId", "eventTypeId", "eventStartDate", "eventEndDate", status, "totalParticipants", "updatedAt")
       VALUES ($1, $2, $3, $4, $5::timestamp, $6::timestamp, $7::"OrderStatus", $8, now())`,
      [id, orgId, customerId, eventTypeId, o.start, o.end, o.status ?? "APPROVED", o.guests ?? null],
    );
  }
  for (const e of fixtures.events) {
    await pool.query(
      `INSERT INTO event (id, "organizationId", "customerId", "eventTypeId", name, "startDate", "endDate", "orderId", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6::timestamp, $7::timestamp, $8, now())`,
      [crypto.randomUUID(), orgId, customerId, eventTypeId, e.name, e.start, e.end, e.orderIndex === undefined ? null : orderIds[e.orderIndex]],
    );
  }
}

/**
 * Stands in for the Platterly admin dashboard (not built yet), which is what
 * connects a caterer's WhatsApp/Email provider: marks the channel's provider connected.
 */
export async function connectNotificationProvider(email: string, channel: "whatsapp" | "email", connected = true): Promise<void> {
  const { rows } = await pool.query<{ organizationId: string }>(
    `SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1`,
    [email],
  );
  const orgId = rows[0]?.organizationId;
  if (!orgId) throw new Error(`No organization found for ${email}`);
  await pool.query(
    `INSERT INTO tenant_setting (id, "organizationId", key, value, "updatedAt") VALUES ($1, $2, $3, $4::jsonb, now())
     ON CONFLICT ("organizationId", key) DO UPDATE SET value = $4::jsonb, "updatedAt" = now()`,
    [crypto.randomUUID(), orgId, `notifications.${channel}.provider`, JSON.stringify({ connected })],
  );
}


/**
 * Chunk 16.3: sets where a person is in the "Stay updated" push popup schedule. Specs mark it NEVER so the popup
 * doesn't sit over the page they are testing; push-prompt.spec.ts resets it to PENDING to test the popup itself.
 */
export async function setPushPromptState(email: string, state: "PENDING" | "LATER" | "ENABLED" | "NEVER" | "EXHAUSTED", nextAtMinutesFromNow?: number): Promise<void> {
  await pool.query(
    `UPDATE "user" SET "pushPromptState" = $2::"PushPromptState", "pushPromptCount" = 0,
       "pushPromptNextAt" = CASE WHEN $3::int IS NULL THEN NULL ELSE (now() AT TIME ZONE 'UTC') + ($3::int * interval '1 minute') END WHERE email = $1`,
    [email, state, nextAtMinutesFromNow ?? null],
  );
}

/**
 * #150: makes the Dashboard page stream in late, the way it does under load. Locks meal_plan_entry (the Dashboard reads it, the app layout does not) for
 * `ms`, so the layout arrives and hydrates first. Resolves once the lock is held; every kitchen's meal plan reads wait meanwhile.
 */
export async function slowDashboardFor(ms: number): Promise<void> {
  const client = await pool.connect();
  await client.query("BEGIN; LOCK TABLE meal_plan_entry IN ACCESS EXCLUSIVE MODE");
  setTimeout(() => void client.query("COMMIT").finally(() => client.release()), ms);
}

export async function getPushPrompt(email: string): Promise<{ state: string; count: number; daysUntilNext: number | null }> {
  // Prisma stores UTC in a zone-less column, so compare against UTC "now" rather than the session's local time.
  const { rows } = await pool.query<{ pushPromptState: string; pushPromptCount: number; days: string | null }>(
    `SELECT "pushPromptState", "pushPromptCount", EXTRACT(EPOCH FROM ("pushPromptNextAt" - (now() AT TIME ZONE 'UTC'))) / 86400 AS days FROM "user" WHERE email = $1`,
    [email],
  );
  return { state: rows[0].pushPromptState, count: rows[0].pushPromptCount, daysUntilNext: rows[0].days === null ? null : Number(rows[0].days) };
}

/**
 * Chunk 16.5: puts an in-app notification in a signed-up caterer's bell, the way a real trigger would. Languages L2 area 5: pass
 * `textKey`/`textParams` to write a keyed row as `notifyTeam` does now; leave them out for a row from before keys existed.
 */
export async function addInAppNotification(
  email: string,
  title: string,
  message: string,
  keyed: { event?: string; textKey?: string; textParams?: Record<string, string | number> } = {},
): Promise<void> {
  const { rows } = await pool.query<{ organizationId: string; userId: string }>(
    `SELECT m."organizationId", m."userId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1`,
    [email],
  );
  if (!rows[0]) throw new Error(`No organization found for ${email}`);
  const { event = "order.new_alert", ...text } = keyed;
  await pool.query(
    `INSERT INTO notification (id, "organizationId", channel, event, "recipientUserId", payload, "createdAt") VALUES ($1, $2, 'IN_APP', $3, $4, $5, now())`,
    [crypto.randomUUID(), rows[0].organizationId, event, rows[0].userId, JSON.stringify({ title, message, ...text })],
  );
}

/**
 * Chunk 14 — a bare-bones customer + order for the billing specs, inserted directly: the order form itself is
 * covered by orders.spec.ts, and billing only needs an order with a total. Returns the ids the spec needs.
 */
export async function seedOrderForBilling(email: string, total: number): Promise<{ orderId: string; organizationId: string; orderNumber: string }> {
  const { rows: members } = await pool.query<{ organizationId: string }>(
    'SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1',
    [email],
  );
  const organizationId = members[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  const customerId = `cust_${suffix}`;
  const orderId = `ord_${suffix}`;
  const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 8999)}`;
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, email, "updatedAt") VALUES ($1, $2, $3, $4, $5, now())', [customerId, organizationId, "Billing Customer", `+9198765${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`, "billing-customer@example.test"]);
  await pool.query(
    `INSERT INTO "order" (id, "organizationId", "customerId", "orderNumber", "eventStartDate", "eventEndDate", "totalParticipants", "adultCount", "individualPricingEnabled", subtotal, total, balance, venue, "updatedAt")
     VALUES ($1, $2, $3, $4, now() + interval '10 days', now() + interval '10 days', 100, 100, true, $5, $5, $5, 'Whitefield Hall', now())`,
    [orderId, organizationId, customerId, orderNumber, total],
  );
  await pool.query(
    `INSERT INTO meal_plan_entry (id, "orderId", date, "mealType", price) VALUES ($1, $2, now() + interval '10 days', 'DINNER', $3)`,
    // Individual Pricing is a per-plate price (AJ, 2026-10-10): 100 adults at total / 100 each make the order total.
    [`mpe_${suffix}`, orderId, total / 100],
  );
  return { orderId, organizationId, orderNumber };
}

/**
 * Worldwide step 0 India lock (T0.5): one order with fixed amounts and dates, a GST invoice and an advance receipt, so the spec can check the exact
 * India strings (Indian grouping, CGST + SGST lines, "16 Dec 2026" dates). Same numbers as the baseline seed (`sharat-docs/runs/2026-12-20-worldwide-baseline/seed-wwb.sql`).
 * Removed with the kitchen by `cleanupOnboardingTestUser`.
 */
export async function seedIndiaLockOrder(email: string): Promise<{ orderId: string; invoiceId: string; receiptId: string }> {
  const { orderId, organizationId } = await seedOrderForBilling(email, 125000);
  const suffix = orderId.slice(4);
  const [invoiceId, receiptId, paymentId] = [`inv_lock_${suffix}`, `rct_lock_${suffix}`, `pay_lock_${suffix}`];
  await pool.query(
    `UPDATE organization SET "gstNumber" = '29ABCDE1234F1Z5', "addressLine1" = '14, Residency Road', city = 'Bengaluru', state = 'Karnataka', "postalCode" = '560025', country = 'India', "gstShowOnInvoices" = true WHERE id = $1`,
    [organizationId],
  );
  // 06:30 UTC is noon in India: the same calendar day in either zone.
  await pool.query(`UPDATE "order" SET "eventStartDate" = '2026-12-16 06:30:00', "eventEndDate" = '2026-12-16 06:30:00', advance = 25000, balance = 100000, "paymentStatus" = 'PARTIALLY_PAID' WHERE id = $1`, [orderId]);
  await pool.query(`UPDATE meal_plan_entry SET date = '2026-12-16 06:30:00' WHERE "orderId" = $1`, [orderId]);
  await pool.query(
    `INSERT INTO payment (id, "organizationId", "orderId", amount, type, method, status, source, "receivedAt", reference, "updatedAt") VALUES ($1, $2, $3, 25000, 'ADVANCE', 'UPI', 'CONFIRMED', 'MANUAL', '2026-12-16 06:30:00', 'UPI-123456', now())`,
    [paymentId, organizationId, orderId],
  );
  const invoiceColumns = `id, "organizationId", "orderId", type, number, status, "issueDate", "dueDate", "customerName", "customerPhone", "businessName", "businessAddress", "businessGstNumber", "gstEnabled", "gstType", "gstRate", "taxableValue", cgst, sgst, igst, total, "receiptForPaymentId", "updatedAt"`;
  await pool.query(
    `INSERT INTO invoice (${invoiceColumns}) VALUES
       ($1, $3, $4, 'INVOICE', 'INV-LOCK-1', 'PARTIALLY_PAID', '2026-12-16', '2026-12-31', 'Billing Customer', '+919800000901', 'India Lock Kitchen', '14, Residency Road, Bengaluru 560025', '29ABCDE1234F1Z5', true, 'CGST_SGST', 5, 119047.62, 2976.19, 2976.19, 0, 125000, NULL, now()),
       ($2, $3, $4, 'RECEIPT', 'RCT-LOCK-1', 'PAID', '2026-12-16', NULL, 'Billing Customer', '+919800000901', 'India Lock Kitchen', '14, Residency Road, Bengaluru 560025', '29ABCDE1234F1Z5', true, 'CGST_SGST', 5, 23809.52, 595.24, 595.24, 0, 25000, $5, now())`,
    [invoiceId, receiptId, organizationId, orderId, paymentId],
  );
  await pool.query(
    `INSERT INTO invoice_item (id, "invoiceId", description, "hsnSac", quantity, rate, amount) VALUES
       ($1, $3, 'Wedding lunch and dinner', '996334', 250, 452.38, 113095.24), ($2, $3, 'Live dosa counter', '996334', 1, 5952.38, 5952.38), ($4, $5, 'Advance', '996334', 1, 23809.52, 23809.52)`,
    [`ii_lock1_${suffix}`, `ii_lock2_${suffix}`, invoiceId, `ii_lock3_${suffix}`, receiptId],
  );
  return { orderId, invoiceId, receiptId };
}

/**
 * Share order spec: an order whose menu the customer has already approved and whose venue form is in, so the customer's
 * link opens straight on the Confirmation page. Returns the approval link's token and the order id. The kitchen gets a
 * phone number so the shared page has something to show. Event 3 days away.
 */
export async function seedApprovedOrderForShare(
  email: string,
  options: { stage?: "CONFIRMATION" | "VENUE" | "REVIEW"; kidsBelow5?: number; kids5To10?: number; multi?: boolean } = {},
): Promise<{ approvalToken: string; orderId: string }> {
  const kidsBelow5 = options.kidsBelow5 ?? 0;
  const kids5To10 = options.kids5To10 ?? 0;
  // "VENUE": approved but the venue details are not in yet, so the link opens on the Venue & Delivery form.
  // "REVIEW": the menu is out with the customer again (a new version after changes) and the order still carries the venue
  // details timestamp of the earlier round, which is what once made the second round fail.
  const stage = options.stage ?? "CONFIRMATION";
  const venueSubmitted = stage === "CONFIRMATION" || stage === "REVIEW";
  const selectionStatus = stage === "REVIEW" ? "SENT_TO_CUSTOMER" : "CUSTOMER_APPROVED";
  const orderStatus = stage === "REVIEW" ? "AWAITING_CUSTOMER_APPROVAL" : "APPROVED";
  const { rows: members } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = members[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  const orderId = `ord_${suffix}`;
  const eventId = `ev_${suffix}`;
  const selectionId = `ms_${suffix}`;
  const versionId = `mv_${suffix}`;
  const approvalToken = `tok_${suffix}_${Math.random().toString(36).slice(2, 12)}`;
  await pool.query('UPDATE organization SET "contactPhone" = $2 WHERE id = $1', [organizationId, "+919800011122"]);
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, email, "updatedAt") VALUES ($1, $2, $3, $4, $5, now())', [`cust_${suffix}`, organizationId, "Share Customer", "+919811122233", "share-customer@example.test"]);
  await pool.query('INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [`et_${suffix}`, organizationId, "Wedding"]);
  await pool.query(
    `INSERT INTO "order" (id, "organizationId", "customerId", "eventTypeId", "orderNumber", status, "eventStartDate", "eventEndDate", "totalParticipants", "adultCount", "childBelow5Count", "child5To10Count", subtotal, total, balance, venue, "eventAddress", "venueDetailsSubmittedAt", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, '${orderStatus}', date_trunc('day', now() at time zone 'UTC') + interval '3 days', date_trunc('day', now() at time zone 'UTC') + interval '3 days', $6, 100, $7, $8, 1000, 1000, 1000, 'Grand Hall', '12 MG Road', ${venueSubmitted ? "now()" : "NULL"}, (now() at time zone 'UTC'), now())`,
    [orderId, organizationId, `cust_${suffix}`, `et_${suffix}`, `ORD-${Math.floor(1000 + Math.random() * 8999)}`, 100 + kidsBelow5 + kids5To10, kidsBelow5, kids5To10],
  );
  await pool.query(
    `INSERT INTO event (id, "organizationId", "customerId", "eventTypeId", "orderId", name, "startDate", "endDate", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, 'Share Customer Wedding', now() + interval '3 days', now() + interval '3 days', now())`,
    [eventId, organizationId, `cust_${suffix}`, `et_${suffix}`, orderId],
  );
  await pool.query(`INSERT INTO menu_selection (id, "organizationId", "eventId", status, "currentVersion", "updatedAt") VALUES ($1, $2, $3, '${selectionStatus}', 1, now())`, [selectionId, organizationId, eventId]);
  const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  const day2 = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
  // "multi": a second event day on another menu, so the Price Summary lists each menu and the venue can differ by day.
  const secondMeal = options.multi
    ? [{ date: day2, mealType: "LUNCH", menuName: "Garden Lunch", pricePerPlate: 300, items: [{ name: "Veg Biryani", quantity: 1, itemType: "MENU_ITEM", unitPrice: 100, category: "Mains" }] }]
    : [];
  const snapshot = {
    customerName: "Share Customer",
    eventTypeName: "Wedding",
    eventStartDate: day,
    eventEndDate: options.multi ? day2 : day,
    venue: "Grand Hall",
    guests: 100 + kidsBelow5 + kids5To10,
    childBelow5Count: kidsBelow5,
    child5To10Count: kids5To10,
    total: 1000,
    meals: [
      {
        date: day,
        mealType: "DINNER",
        menuName: "Royal Dinner",
        pricePerPlate: 400,
        items: [
          { name: "Paneer Tikka", quantity: 1, itemType: "MENU_ITEM", unitPrice: 150, category: "Starters" },
          { name: "Dal Makhani", quantity: 1, itemType: "MENU_ITEM", unitPrice: 120, category: "Mains" },
          { name: "Chaat Counter", quantity: 1, itemType: "ADD_ON", unitPrice: 2000, addOnType: "LIVE_COUNTER", priceType: "FIXED" },
        ],
      },
    ],
    ...(options.multi ? { breakdown: { menuAmount: 100 * (400 + 300), extrasAmount: 0, liveCountersAmount: 2000, addOnsAmount: 0, childrenCharge: 0, adjustments: 0 } } : {}),
    selectedItems: [],
    isCustomMenu: false,
  };
  snapshot.meals.push(...secondMeal);
  await pool.query(`INSERT INTO menu_version (id, "menuSelectionId", "versionNumber", status, snapshot, "sentAt") VALUES ($1, $2, 1, '${selectionStatus}', $3, now())`, [versionId, selectionId, JSON.stringify(snapshot)]);
  await pool.query(`INSERT INTO secure_access_token (id, "organizationId", "resourceType", "resourceId", token, "expiresAt") VALUES ($1, $2, 'MENU_APPROVAL', $3, $4, now() + interval '30 days')`, [`sat_${suffix}`, organizationId, versionId, approvalToken]);
  return { approvalToken, orderId };
}

/** Public multi-meal spec: each meal-plan entry of the kitchen's (only) order, with the menu it is on and its per-plate price. */
export async function getOrderMealMenus(slug: string): Promise<{ mealType: string; menuName: string | null; price: number; orderKind: string }[]> {
  const { rows } = await pool.query(
    `SELECT e."mealType", m.name AS "menuName", e.price, o."orderKind"
     FROM meal_plan_entry e JOIN "order" o ON o.id = e."orderId" JOIN organization org ON org.id = o."organizationId" LEFT JOIN menu m ON m.id = e."menuId"
     WHERE org.slug = $1 ORDER BY e."mealType"`,
    [slug],
  );
  return rows.map((r) => ({ mealType: r.mealType, menuName: r.menuName, price: Number(r.price), orderKind: r.orderKind }));
}

/** Payment grace spec: puts the user's kitchen on a paid (ACTIVE) plan whose period ended `daysAgo` days ago. */
export async function setPaidPeriodEnded(email: string, daysAgo: number): Promise<void> {
  await pool.query(
    `UPDATE subscription SET status = 'ACTIVE', "trialEndsAt" = NULL, "currentPeriodEnd" = (now() at time zone 'UTC') - make_interval(days => $2)
     WHERE "organizationId" = (SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1) AND "endDate" IS NULL`,
    [email, daysAgo],
  );
  // #104: the same in Ops's snapshot; validUntil stays ahead so only the paid period has ended, not the snapshot itself.
  await updateOpsSnapshot(email, (data) => ({ ...data, status: "ACTIVE", trialEndsAt: null, currentPeriodEnd: new Date(Date.now() - daysAgo * 86_400_000).toISOString(), validUntil: new Date(Date.now() + 86_400_000).toISOString() }));
}

/** Adds `count` plain customers to the user's business, for the list paging spec. */
export async function seedCustomers(email: string, count: number, from = 1): Promise<void> {
  const { rows } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = rows[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  for (let i = from; i < from + count; i++) {
    await pool.query('INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, $3, $4, now())', [`cust_pg_${Date.now()}_${i}`, organizationId, `Paging Customer ${String(i).padStart(2, "0")}`, `+9197000${String(i).padStart(5, "0")}`]);
  }
}

/**
 * Two Draft quotations for one customer (no email, so Send emails no one), 20 days ahead: one complete, one without a venue (Send
 * refuses it). For the quotations language spec. Returns their ids and the customer's name.
 */
export async function seedQuotations(email: string): Promise<{ complete: string; noVenue: string; customerName: string }> {
  const { rows } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = rows[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const tag = `${Date.now()}`;
  const customerName = "Quote Customer";
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, $3, $4, now())', [`cust_q_${tag}`, organizationId, customerName, "+919700099001"]);
  await pool.query('INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [`evt_q_${tag}`, organizationId, "Wedding"]);
  const day = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const insert = (id: string, venue: string | null) =>
    pool.query(
      'INSERT INTO quotation (id, "organizationId", "customerId", "eventTypeId", "eventStartDate", "eventEndDate", venue, "adultCount", "totalParticipants", status, "updatedAt") VALUES ($1, $2, $3, $4, $5, $5, $6, 100, 100, \'DRAFT\', now())',
      [id, organizationId, `cust_q_${tag}`, `evt_q_${tag}`, day, venue],
    );
  await insert(`quo_q_${tag}_ok`, "Lotus Hall");
  await insert(`quo_q_${tag}_nv`, null);
  return { complete: `quo_q_${tag}_ok`, noVenue: `quo_q_${tag}_nv`, customerName };
}

/** Gives an order real meal slots (a day and a meal each), as a team-built order has, so Order Details can list its events. `date` is "YYYY-MM-DD". */
export async function seedMealSlots(orderId: string, slots: { date: string; mealType: "BREAKFAST" | "LUNCH" | "HITEA" | "DINNER" | "OTHER" }[]): Promise<void> {
  for (const [index, slot] of slots.entries()) {
    await pool.query('INSERT INTO meal_plan_entry (id, "orderId", date, "mealType") VALUES ($1, $2, $3, $4::"MealType")', [`mpe_${Math.random().toString(36).slice(2, 10)}_${index}`, orderId, slot.date, slot.mealType]);
  }
  // The event runs from the first to the last slot, so saving the order does not pull a meal back onto the first day.
  const dates = slots.map((slot) => slot.date).sort();
  await pool.query('UPDATE "order" SET "eventStartDate" = $2, "eventEndDate" = $3, "orderKind" = $4::"OrderKind" WHERE id = $1', [orderId, dates[0], dates[dates.length - 1], dates[0] === dates[dates.length - 1] && slots.length === 1 ? "SINGLE" : "MULTI"]);
}

/** Puts the order's menu approval back in a stage (for example DRAFT, where the order's customer, event and pricing can still be edited). */
export async function setMenuSelectionStatus(orderId: string, status: "DRAFT" | "SENT_TO_CUSTOMER" | "CUSTOMER_APPROVED" | "CHANGES_REQUESTED" | "FINAL_LOCKED"): Promise<void> {
  await pool.query('UPDATE menu_selection SET status = $2::"MenuSelectionStatus" WHERE "eventId" IN (SELECT id FROM event WHERE "orderId" = $1)', [orderId, status]);
}

/** Says whether the order's venue differs by event (Order Details), which is what gives logistics a record per event. */
export async function setOrderVenuePerEvent(orderId: string, perEvent: boolean): Promise<void> {
  await pool.query('UPDATE "order" SET "venuePerEvent" = $2 WHERE id = $1', [orderId, perEvent]);
}

/** Moves an order's event `daysAgo` days into the past (and optionally cancels it), for the Overdue payment specs. */
export async function setOrderEventPast(orderId: string, daysAgo: number, status?: "CANCELLED" | "COMPLETED"): Promise<void> {
  await pool.query(
    // "Today" is the business's day (India time), not UTC: the app counts overdue days from the business's own midnight, and
    // between 00:00 and 05:30 IST the two dates differ, which made "3 days ago" read as 4 days overdue.
    `UPDATE "order" SET "eventStartDate" = date_trunc('day', now() at time zone $3) - make_interval(days => $2), "eventEndDate" = date_trunc('day', now() at time zone $3) - make_interval(days => $2)${status ? `, status = '${status}'` : ""} WHERE id = $1`,
    [orderId, daysAgo, DEFAULT_TIME_ZONE],
  );
}

/**
 * Chunk 18.4 — an order that is already with the kitchen (Sent to Kitchen), 100 guests today, with one meal that has
 * the named Food Item on it. Inserted directly: the order form and the approval flow have their own specs.
 */
export async function seedKitchenOrderWithDish(email: string, dishName: string): Promise<{ orderId: string; orderNumber: string }> {
  const { rows: members } = await pool.query<{ organizationId: string }>(
    'SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1',
    [email],
  );
  const organizationId = members[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const { rows: dishes } = await pool.query<{ id: string }>('SELECT id FROM menu_item WHERE "organizationId" = $1 AND name = $2', [organizationId, dishName]);
  if (!dishes[0]) throw new Error(`No food item called ${dishName}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  const customerId = `cust_${suffix}`;
  const orderId = `ord_${suffix}`;
  const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 8999)}`;
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, $3, $4, now())', [customerId, organizationId, "Kitchen Customer", `+9198111${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`]);
  await pool.query('INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [`et_${suffix}`, organizationId, "Wedding"]);
  await pool.query(
    `INSERT INTO "order" (id, "organizationId", "customerId", "eventTypeId", "orderNumber", status, "eventStartDate", "eventEndDate", "totalParticipants", "adultCount", subtotal, total, balance, "updatedAt")
     VALUES ($1, $2, $3, $5, $4, 'SENT_TO_KITCHEN', now(), now(), 100, 100, 1000, 1000, 1000, now())`,
    [orderId, organizationId, customerId, orderNumber, `et_${suffix}`],
  );
  // The kitchen has moved the menu from Pending to In Preparation (AJ, 2026-10-19): that is what activates the order's Inventory tab.
  await pool.query(
    `INSERT INTO event (id, "organizationId", "customerId", "eventTypeId", name, "startDate", "endDate", "guestCount", "orderId", "updatedAt") VALUES ($1, $2, $3, $4, 'Wedding', now(), now(), 100, $5, now())`,
    [`ev_${suffix}`, organizationId, customerId, `et_${suffix}`, orderId],
  );
  await pool.query(
    `INSERT INTO menu_selection (id, "organizationId", "eventId", status, "kitchenProductionStatus", "currentVersion", "lockedAt", "updatedAt") VALUES ($1, $2, $3, 'FINAL_LOCKED', 'IN_PREPARATION', 1, now(), now())`,
    [`ms_${suffix}`, organizationId, `ev_${suffix}`],
  );
  await pool.query(`INSERT INTO meal_plan_entry (id, "orderId", date, "mealType") VALUES ($1, $2, now(), 'LUNCH')`, [`mpe_${suffix}`, orderId]);
  await pool.query(
    `INSERT INTO order_item (id, "orderId", "itemType", "menuItemId", "mealPlanEntryId", name, "unitPrice", quantity) VALUES ($1, $2, 'MENU_ITEM', $3, $4, $5, 100, 1)`,
    [`oi_${suffix}`, orderId, dishes[0].id, `mpe_${suffix}`, dishName],
  );
  return { orderId, orderNumber };
}

/** Chunk 19.2 — an order with its event (3 days away, 100 guests), for the staffing spec. */
export async function seedOrderWithEvent(email: string): Promise<{ orderId: string; orderNumber: string }> {
  const { rows: members } = await pool.query<{ organizationId: string }>(
    'SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1',
    [email],
  );
  const organizationId = members[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  const orderId = `ord_${suffix}`;
  const orderNumber = `ORD-${Math.floor(1000 + Math.random() * 8999)}`;
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, $3, $4, now())', [`cust_${suffix}`, organizationId, "Staffing Customer", `+9198222${String(Math.floor(Math.random() * 100000)).padStart(5, "0")}`]);
  await pool.query('INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [`et_${suffix}`, organizationId, "Wedding"]);
  await pool.query(
    `INSERT INTO "order" (id, "organizationId", "customerId", "eventTypeId", "orderNumber", status, "eventStartDate", "eventEndDate", "totalParticipants", "adultCount", subtotal, total, balance, "updatedAt")
     VALUES ($1, $2, $3, $4, $5, 'APPROVED', now() + interval '3 days', now() + interval '3 days', 100, 100, 1000, 1000, 1000, now())`,
    [orderId, organizationId, `cust_${suffix}`, `et_${suffix}`, orderNumber],
  );
  await pool.query(
    `INSERT INTO event (id, "organizationId", "customerId", "eventTypeId", name, "startDate", "endDate", "guestCount", "orderId", "updatedAt")
     VALUES ($1, $2, $3, $4, 'Wedding', now() + interval '3 days', now() + interval '3 days', 100, $5, now())`,
    [`ev_${suffix}`, organizationId, `cust_${suffix}`, `et_${suffix}`, orderId],
  );
  return { orderId, orderNumber };
}

/** #136: gives a seeded order a meal on its event day, so staff bookings compare by date and meal. */
export async function addOrderMeal(orderId: string, mealType: "BREAKFAST" | "LUNCH" | "DINNER"): Promise<void> {
  await pool.query(
    `INSERT INTO meal_plan_entry (id, "orderId", date, "mealType") SELECT $1, o.id, date_trunc('day', o."eventStartDate"), $2::"MealType" FROM "order" o WHERE o.id = $3`,
    [`mpe_${Math.random().toString(36).slice(2, 10)}`, mealType, orderId],
  );
}

/** Chunk 23: puts an order's event at a named location. */
export async function assignOrderEventToLocation(orderId: string, locationName: string): Promise<void> {
  await pool.query(
    `UPDATE event SET "assignedKitchenId" = (SELECT k.id FROM kitchen k WHERE k.name = $2 AND k."organizationId" = event."organizationId") WHERE "orderId" = $1`,
    [orderId, locationName],
  );
}

/** Chunk 23: a draft purchase order for a named location (null = not tied to one). */
export async function seedPurchaseOrder(email: string, locationName: string | null): Promise<string> {
  const { rows } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = rows[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  await pool.query('INSERT INTO supplier (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [`sup_${suffix}`, organizationId, `Supplier ${suffix}`]);
  await pool.query('INSERT INTO inventory (id, "organizationId", name, category, unit, "updatedAt") VALUES ($1, $2, $3, $4, $5, now())', [`inv_${suffix}`, organizationId, `Item ${suffix}`, "Grains", "kg"]);
  await pool.query(
    `INSERT INTO purchase_order (id, "organizationId", number, "supplierId", "kitchenId", "updatedAt")
     VALUES ($1, $2, $3, $4, (SELECT k.id FROM kitchen k WHERE k.name = $5 AND k."organizationId" = $2), now())`,
    [`po_${suffix}`, organizationId, `PO-${suffix}`, `sup_${suffix}`, locationName],
  );
  await pool.query('INSERT INTO purchase_order_item (id, "purchaseOrderId", "inventoryId", quantity, "unitCost") VALUES ($1, $2, $3, 5, 40)', [`poi_${suffix}`, `po_${suffix}`, `inv_${suffix}`]);
  return `po_${suffix}`;
}

/** Chunk 23: makes the signed-up person a manager held to a named location (the owner cannot be held). */
export async function holdMemberToLocation(email: string, locationName: string): Promise<void> {
  await pool.query(
    `UPDATE member SET role = 'manager', "locationId" = (SELECT k.id FROM kitchen k WHERE k.name = $2 AND k."organizationId" = member."organizationId")
     WHERE "userId" = (SELECT id FROM "user" WHERE email = $1)`,
    [email, locationName],
  );
}

/** A PENDING Razorpay payment, as `startRazorpayCheckout` records it before the customer pays. */
export async function seedPendingRazorpayPayment(organizationId: string, orderId: string, razorpayOrderId: string, amount: number): Promise<void> {
  await pool.query(
    `INSERT INTO payment (id, "organizationId", "orderId", amount, type, method, status, source, "receivedAt", "razorpayOrderId", "updatedAt")
     VALUES ($1, $2, $3, $4, 'ADVANCE', 'UPI', 'PENDING', 'RAZORPAY', now(), $5, now())`,
    [`pay_${Math.random().toString(36).slice(2, 10)}`, organizationId, orderId, amount, razorpayOrderId],
  );
}

export async function getPaymentsForOrder(orderId: string): Promise<{ status: string; amount: string; razorpayPaymentId: string | null }[]> {
  const { rows } = await pool.query<{ status: string; amount: string; razorpayPaymentId: string | null }>('SELECT status, amount::text, "razorpayPaymentId" FROM payment WHERE "orderId" = $1 ORDER BY "createdAt"', [orderId]);
  return rows;
}

export async function getOrderMoney(orderId: string): Promise<{ advance: string; balance: string; paymentStatus: string }> {
  const { rows } = await pool.query<{ advance: string; balance: string; paymentStatus: string }>('SELECT advance::text, balance::text, "paymentStatus"::text FROM "order" WHERE id = $1', [orderId]);
  return rows[0];
}

/** The customer link a "Send Invoice" produced (the log-only notify() keeps it in the notification payload). */
export async function getLatestInvoiceLink(organizationId: string, event: "invoice.sent" | "receipt.sent"): Promise<string | null> {
  const { rows } = await pool.query<{ url: string | null }>(
    `SELECT payload->>'url' AS url FROM notification WHERE "organizationId" = $1 AND event = $2 ORDER BY "createdAt" DESC LIMIT 1`,
    [organizationId, event],
  );
  return rows[0]?.url ?? null;
}

/**
 * With OPS_BILLING on, Caterly reads Ops's snapshot (`ops_snapshot`), not the subscription rows, so a plan change made for a test has to be made there too.
 * Waits up to 20 s for the first snapshot Ops sends the new kitchen, then rewrites its data with `change`. Does nothing with OPS_BILLING off.
 */
async function updateOpsSnapshot(email: string, change: (data: Record<string, unknown>) => Record<string, unknown>): Promise<void> {
  if (process.env.OPS_BILLING !== "1") return;
  for (let i = 0; i < 40; i++) {
    const { rows } = await pool.query(`SELECT s."businessId", s.data FROM ops_snapshot s JOIN member m ON m."organizationId" = s."organizationId" JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1`, [email]);
    if (rows[0]) {
      await pool.query(`UPDATE ops_snapshot SET data = $2::jsonb WHERE "businessId" = $1`, [rows[0].businessId, JSON.stringify(change(rows[0].data))]);
      return;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** Chunk 20: runs a kitchen's trial out (or a paid period out), so the paywall applies. */
export async function expireSubscription(email: string): Promise<void> {
  await pool.query(
    `UPDATE subscription SET "trialEndsAt" = now() - interval '1 day'
     WHERE "endDate" IS NULL AND "organizationId" IN (SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1)`,
    [email],
  );
  // #104: the same trial end in Ops's snapshot.
  await updateOpsSnapshot(email, (data) => ({ ...data, status: "TRIALING", trialEndsAt: new Date(Date.now() - 86_400_000).toISOString() }));
}

/** Chunk 20: what a successful payment leaves behind, without going through Razorpay. */
export async function activatePaidPlan(email: string, planCode: string, daysFromNow: number, interval: "MONTHLY" | "ANNUAL" = "MONTHLY", entitlements: Record<string, boolean | number | null> = {}): Promise<void> {
  await pool.query(
    `WITH org AS (SELECT m."organizationId" AS id FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1),
          ended AS (UPDATE subscription SET status = 'CANCELLED', "endDate" = now() WHERE "endDate" IS NULL AND "organizationId" IN (SELECT id FROM org))
     INSERT INTO subscription (id, "organizationId", "subscriptionPlanId", status, "startDate", "billingInterval", "currentPeriodEnd", "updatedAt")
     SELECT 'sub_' || substr(md5(random()::text), 1, 10), org.id, p.id, 'ACTIVE', now(), $4::"BillingInterval", now() + ($3 || ' days')::interval, now()
     FROM org, subscription_plan p WHERE p.code = $2`,
    [email, planCode, String(daysFromNow), interval],
  );
  // The snapshot is made paid too. validUntil is how long the snapshot itself holds, not the period: a past one (an ended period) would make Caterly
  // ignore the snapshot as invalid ("validUntil is before issuedAt", #104), so it stays at least a day ahead.
  const end = new Date(Date.now() + daysFromNow * 86_400_000).toISOString();
  const validUntil = new Date(Date.now() + Math.max(daysFromNow, 1) * 86_400_000).toISOString();
  await updateOpsSnapshot(email, (data) => ({ ...data, status: "ACTIVE", plan: { code: planCode, name: planCode }, interval, trialEndsAt: null, currentPeriodEnd: end, validUntil, entitlements: { ...(data.entitlements as object), ...entitlements } }));
}

/** Chunk 23: moves a kitchen onto a plan that includes multiple locations (its own plan row, not the shared ones). */
export async function givePlanWithMultiLocation(email: string): Promise<void> {
  await pool.query(
    `INSERT INTO subscription_plan (id, code, name, "multiLocation", "updatedAt")
     VALUES ('plan_e2e_multi_location', 'e2e-multi-location', 'E2E Multi Location', true, now())
     ON CONFLICT (code) DO UPDATE SET "multiLocation" = true`,
  );
  await activatePaidPlan(email, "e2e-multi-location", 30, "MONTHLY", { multiLocation: true });
}

/** Chunk 22: a storefront lead whose journey started from the kitchen's most recent visit from `source`. Returns the customer id. */
export async function seedLeadFromVisit(email: string, source: string): Promise<string> {
  const { rows: orgRows } = await pool.query<{ id: string }>(
    `SELECT m."organizationId" AS id FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1`,
    [email],
  );
  const organizationId = orgRows[0].id;
  const { rows: visitRows } = await pool.query<{ id: string }>(
    `SELECT id FROM storefront_visit WHERE "organizationId" = $1 AND source = $2 ORDER BY "visitedAt" DESC LIMIT 1`,
    [organizationId, source],
  );
  const customerId = `cust_${Math.random().toString(36).slice(2, 10)}`;
  await pool.query(
    `INSERT INTO customer (id, "organizationId", name, phone, "isEnquiry", "leadSource", "updatedAt") VALUES ($1, $2, 'Visit Lead', '+919800000088', true, 'STOREFRONT', now())`,
    [customerId, organizationId],
  );
  const eventTypeId = `et_${Math.random().toString(36).slice(2, 10)}`;
  await pool.query(`INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, 'Wedding', now())`, [eventTypeId, organizationId]);
  await pool.query(
    `INSERT INTO storefront_draft (id, "organizationId", "customerId", status, "currentStep", data, "visitId", "updatedAt") VALUES ($1, $2, $3, 'IN_PROGRESS', 2, $5::jsonb, $4, now())`,
    [`draft_${Math.random().toString(36).slice(2, 10)}`, organizationId, customerId, visitRows[0].id, JSON.stringify({ eventTypeId })],
  );
  return customerId;
}

/** Resets the platform sidebar notice to off and empty (the notice is one shared row, so a spec that sets it must put it back). */
export async function clearPlatformNotice(): Promise<void> {
  await pool.query(`DELETE FROM platform_notice WHERE id = 'platform'`);
}

/** Switches the platform sidebar notice on, as Platterly Ops's notice screen does for a product (the row catering reads while OPS_BILLING is off). */
export async function setPlatformNotice(notice: { title: string; message: string; buttonLabel: string; buttonUrl: string }, email?: string): Promise<void> {
  if (email && process.env.OPS_BILLING === "1") await setOpsNotice(email, true, notice);
  await pool.query(
    `INSERT INTO platform_notice (id, enabled, title, message, "buttonLabel", "buttonUrl", "updatedAt") VALUES ('platform', true, $1, $2, $3, $4, now())
     ON CONFLICT (id) DO UPDATE SET enabled = true, title = $1, message = $2, "buttonLabel" = $3, "buttonUrl" = $4, "updatedAt" = now()`,
    [notice.title, notice.message, notice.buttonLabel, notice.buttonUrl],
  );
}

/** With OPS_BILLING on, the notice Ops pushed for this kitchen (the row Caterly reads instead of the shared one). */
async function setOpsNotice(email: string, enabled: boolean, notice: { title: string; message: string; buttonLabel: string; buttonUrl: string }): Promise<void> {
  await pool.query(
    `INSERT INTO ops_notice ("businessId", "organizationId", enabled, title, message, "buttonLabel", "buttonUrl", "updatedAt")
     SELECT o."businessId", o.id, $2, $3, $4, $5, $6, now() FROM organization o JOIN member m ON m."organizationId" = o.id JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1
     ON CONFLICT ("businessId") DO UPDATE SET enabled = $2, title = $3, message = $4, "buttonLabel" = $5, "buttonUrl" = $6, "updatedAt" = now()`,
    [email, enabled, notice.title, notice.message, notice.buttonLabel, notice.buttonUrl],
  );
}

/** Switches the platform sidebar notice off (what Ops's "show the notice" switch does), keeping its text. */
export async function switchOffPlatformNotice(email?: string): Promise<void> {
  if (email && process.env.OPS_BILLING === "1") await pool.query(`UPDATE ops_notice SET enabled = false WHERE "organizationId" IN (SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1)`, [email]);
  await pool.query(`UPDATE platform_notice SET enabled = false WHERE id = 'platform'`);
}

/** Approval payment spec: the references (UPI transaction numbers) of an order's payments. */
export async function getPaymentReferences(orderId: string): Promise<{ reference: string | null; status: string; amount: number }[]> {
  const { rows } = await pool.query('SELECT reference, status, amount FROM payment WHERE "orderId" = $1 ORDER BY "createdAt"', [orderId]);
  return rows.map((r) => ({ reference: r.reference, status: r.status, amount: Number(r.amount) }));
}

/** Approval payment spec: where the menu approval and the order stand (the customer must reach the confirmation before either changes). */
export async function getApprovalState(orderId: string): Promise<{ selection: string; order: string }> {
  const { rows } = await pool.query(
    `SELECT ms.status AS selection, o.status AS "order" FROM "order" o JOIN event e ON e."orderId" = o.id JOIN menu_selection ms ON ms."eventId" = e.id WHERE o.id = $1`,
    [orderId],
  );
  return { selection: rows[0].selection, order: rows[0].order };
}

/** Order lock spec: puts an order straight into a status (as the kitchen's hand-off or completion would). */
export async function setOrderStatus(orderId: string, status: "PENDING_REVIEW" | "AWAITING_CUSTOMER_APPROVAL" | "APPROVED" | "SENT_TO_KITCHEN" | "COMPLETED"): Promise<void> {
  await pool.query('UPDATE "order" SET status = $2 WHERE id = $1', [orderId, status]);
}

/** Marks the user's business as having claimed its public link, so the dashboard shows the real link and QR actions. */
export async function markPublicLinkClaimed(email: string): Promise<void> {
  await pool.query(
    `UPDATE organization SET "slugChangeCount" = 1
     WHERE id IN (SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1)`,
    [email],
  );
}

export interface ReviewFixtureOptions {
  customer: string;
  /** Makes the order number and the menu / dish names the same on every run (1 to 99), so two runs can be compared pixel for pixel. */
  ordinal: number;
  status: "DRAFT" | "SENT_TO_CUSTOMER" | "CUSTOMER_REVIEWING" | "CHANGES_REQUESTED" | "CUSTOMER_APPROVED" | "FINAL_LOCKED";
  /** How many versions were sent to the customer (the last one is the current version while a menu is out). */
  versions?: number;
  /** Customer-picked dishes, no price: the team quotes a per-plate price. */
  customMenu?: boolean;
  /** A live customer link on the current version. */
  link?: boolean;
  venueSubmitted?: boolean;
  /** The order has an Event but no menu approval yet (legacy and not-started orders). */
  noSelection?: boolean;
  /** The order has no Event Type (so no Event and no menu approval, and none can start). */
  noEventType?: boolean;
  /** Put the order straight into this status (a Completed or Cancelled order). */
  orderStatus?: "COMPLETED" | "CANCELLED";
  notes?: { authorType: "CUSTOMER" | "KITCHEN" | "TEAM"; body: string; versionNumber?: number }[];
}

const ORDER_FOR_MENU = {
  DRAFT: "PENDING_REVIEW",
  CHANGES_REQUESTED: "PENDING_REVIEW",
  SENT_TO_CUSTOMER: "AWAITING_CUSTOMER_APPROVAL",
  CUSTOMER_REVIEWING: "AWAITING_CUSTOMER_APPROVAL",
  CUSTOMER_APPROVED: "APPROVED",
  FINAL_LOCKED: "SENT_TO_KITCHEN",
} as const;

/**
 * Menu Approvals review-page spec: one order three days out with a Dinner meal on a Menu (or, for a custom menu, a Dinner with
 * picked dishes and no Menu), one event, one menu selection in the given state, its sent versions (with dish ids in the
 * snapshot so Compare works), team/customer notes and, optionally, the live customer link. Inserted directly so a spec can
 * reach every state of the review page without driving the whole public flow.
 */
export async function seedReviewFixture(email: string, options: ReviewFixtureOptions): Promise<{ orderId: string; selectionId: string; customerPhone: string }> {
  const { rows: members } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = members[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  const suffix = Math.random().toString(36).slice(2, 10);
  const orderId = `ord_${suffix}`;
  const eventId = `ev_${suffix}`;
  const selectionId = `ms_${suffix}`;
  const customerId = `cust_${suffix}`;
  const eventTypeId = `et_${suffix}`;
  const menuId = `mn_${suffix}`;
  const dishId = `mi_${suffix}`;
  const versions = options.versions ?? 0;
  // Fixed dates and times, so the page reads the same on every run (the planner and the history show them).
  const day = "2027-01-15";
  const sentAt = (hoursBack: number) => `2026-10-01 ${String(12 - hoursBack).padStart(2, "0")}:30:00+00`;
  const customerPhone = `+9199${Math.floor(10000000 + Math.random() * 89999999)}`;
  await pool.query('INSERT INTO customer (id, "organizationId", name, phone, "updatedAt") VALUES ($1, $2, $3, $4, now())', [customerId, organizationId, options.customer, customerPhone]);
  await pool.query('INSERT INTO event_type (id, "organizationId", name, "updatedAt") VALUES ($1, $2, $3, now())', [eventTypeId, organizationId, "Wedding"]);
  await pool.query(`INSERT INTO menu (id, "organizationId", name, "menuType", "pricePerPlate", "updatedAt") VALUES ($1, $2, $3, 'VEGETARIAN', 400, now())`, [menuId, organizationId, `Royal Dinner ${options.ordinal}`]);
  await pool.query(`INSERT INTO menu_item (id, "organizationId", name, "foodType", price, "updatedAt") VALUES ($1, $2, $3, 'VEGETARIAN', 150, now())`, [dishId, organizationId, `Paneer Tikka ${options.ordinal}`]);
  await pool.query(
    `INSERT INTO "order" (id, "organizationId", "customerId", "eventTypeId", "orderNumber", status, "eventStartDate", "eventEndDate", "totalParticipants", "adultCount", subtotal, total, balance, "venueDetailsSubmittedAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, '${options.orderStatus ?? ORDER_FOR_MENU[options.status]}', $6::date, $6::date, 100, 100, 40000, 40000, 40000, ${options.venueSubmitted ? "'2026-10-01 14:00:00+00'" : "NULL"}, now())`,
    [orderId, organizationId, customerId, options.noEventType ? null : eventTypeId, `ORD-${9000 + options.ordinal}`, day],
  );
  if (!options.noEventType) {
    await pool.query(
      `INSERT INTO event (id, "organizationId", "customerId", "eventTypeId", "orderId", name, "startDate", "endDate", "guestCount", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7::date, $7::date, 100, now())`,
      [eventId, organizationId, customerId, eventTypeId, orderId, `${options.customer} Wedding`, day],
    );
  }
  const mealId = `mp_${suffix}`;
  await pool.query(`INSERT INTO meal_plan_entry (id, "orderId", date, "mealType", "menuId") VALUES ($1, $2, $3::date, 'DINNER', $4)`, [mealId, orderId, day, options.customMenu ? null : menuId]);
  await pool.query(
    `INSERT INTO order_item (id, "orderId", "itemType", "menuItemId", name, "unitPrice", "mealPlanEntryId") VALUES ($1, $2, 'MENU_ITEM', $3, $4, 150, $5)`,
    [`oi_${suffix}`, orderId, dishId, `Paneer Tikka ${options.ordinal}`, mealId],
  );
  if (options.noSelection || options.noEventType) return { orderId, selectionId: "", customerPhone };
  await pool.query(
    `INSERT INTO menu_selection (id, "organizationId", "eventId", status, "kitchenProductionStatus", "currentVersion", "isCustomMenu", "lockedAt", "updatedAt")
     VALUES ($1, $2, $3, '${options.status}', 'PENDING', $4, $5, ${options.status === "FINAL_LOCKED" ? "'2026-10-02 12:00:00+00'" : "NULL"}, now())`,
    [selectionId, organizationId, eventId, Math.max(versions, 1), options.customMenu === true],
  );
  for (let v = 1; v <= versions; v++) {
    const snapshot = {
      customerName: options.customer,
      eventTypeName: "Wedding",
      eventStartDate: day,
      eventEndDate: day,
      venue: null,
      guests: 100,
      total: 40000 + v * 100,
      meals: [
        {
          date: day,
          mealType: "DINNER",
          menuName: `Royal Dinner ${options.ordinal}`,
          menuId,
          price: null,
          pricePerPlate: 400,
          items: [{ name: `Paneer Tikka ${options.ordinal}`, quantity: 1, itemType: "MENU_ITEM", catalogId: dishId, unitPrice: 150, category: "Starters" }],
        },
      ],
      selectedItems: [],
      isCustomMenu: options.customMenu === true,
    };
    const versionId = `mv_${suffix}_${v}`;
    await pool.query(
      `INSERT INTO menu_version (id, "menuSelectionId", "versionNumber", status, snapshot, "sentAt", "supersededAt")
       VALUES ($1, $2, $3, 'SENT_TO_CUSTOMER', $4, $5, ${v < versions ? "'2026-10-01 12:45:00+00'" : "NULL"})`,
      [versionId, selectionId, v, JSON.stringify(snapshot), sentAt(versions - v + 1)],
    );
    if (options.link && v === versions) {
      await pool.query(`INSERT INTO secure_access_token (id, "organizationId", "resourceType", "resourceId", token) VALUES ($1, $2, 'MENU_APPROVAL', $3, $4)`, [`sat_${suffix}`, organizationId, versionId, `tok_${suffix}`]);
    }
  }
  for (const [index, note] of (options.notes ?? []).entries()) {
    await pool.query(
      `INSERT INTO menu_approval_note (id, "organizationId", "menuSelectionId", "versionNumber", "authorType", "authorName", body, "createdAt") VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [`mn_${suffix}_${index}`, organizationId, selectionId, note.versionNumber ?? null, note.authorType, note.authorType === "CUSTOMER" ? options.customer : null, note.body, `2026-10-01 13:0${index}:00+00`],
    );
  }
  return { orderId, selectionId, customerPhone };
}

/**
 * Replaces what a role may do in the user's business, the way the owner's Manage Role Permissions saves it: a full matrix, so a module
 * not named in `grants` is switched off (e.g. { orders: ["view"], menus: ["view", "approve"] } makes a role that approves menus but
 * cannot edit orders, and cannot open Kitchen, Recipes or Stock either). A partial override that leaves a module unlisted keeps its
 * preset instead; use `setSensitiveGrants` for that.
 */
export async function setRoleGrants(email: string, role: string, grants: Record<string, string[]>): Promise<void> {
  const full: Record<string, string[]> = Object.fromEntries(MATRIX_MODULES.map((mod) => [mod.key, []]));
  await saveRoleOverride(email, role, { ...full, ...grants });
}

/** Grants a role only the named sensitive-data keys; every module keeps its preset. An empty list takes them all away. */
export async function setSensitiveGrants(email: string, role: string, keys: string[]): Promise<void> {
  await saveRoleOverride(email, role, { sensitive: keys });
}

async function saveRoleOverride(email: string, role: string, grants: Record<string, string[]>): Promise<void> {
  const { rows } = await pool.query<{ organizationId: string }>('SELECT m."organizationId" FROM member m JOIN "user" u ON u.id = m."userId" WHERE u.email = $1 LIMIT 1', [email]);
  const organizationId = rows[0]?.organizationId;
  if (!organizationId) throw new Error(`No organization for ${email}`);
  await pool.query(
    `INSERT INTO "RolePermissionOverride" (id, "organizationId", role, grants, "updatedAt") VALUES ($1, $2, $3, $4, now())
     ON CONFLICT ("organizationId", role) DO UPDATE SET grants = EXCLUDED.grants, "updatedAt" = now()`,
    [`rpo_${Math.random().toString(36).slice(2, 10)}`, organizationId, role, JSON.stringify(grants)],
  );
}

export async function getOrderRow(orderId: string): Promise<{ discount: string; total: string; notes: string | null }> {
  const { rows } = await pool.query('SELECT discount::text, total::text, notes FROM "order" WHERE id = $1', [orderId]);
  return rows[0];
}

export async function countInvoicesForOrder(orderId: string): Promise<number> {
  const { rows } = await pool.query('SELECT count(*)::int AS n FROM invoice WHERE "orderId" = $1', [orderId]);
  return rows[0].n;
}

/** Orders-list spec: moves an order and its event to a given day (an ISO date), e.g. into the past. */
export async function setOrderEventDay(orderId: string, isoDay: string): Promise<void> {
  await pool.query('UPDATE "order" SET "eventStartDate" = $2::date, "eventEndDate" = $2::date WHERE id = $1', [orderId, isoDay]);
  await pool.query('UPDATE event SET "startDate" = $2::date, "endDate" = $2::date WHERE "orderId" = $1', [orderId, isoDay]);
}

export async function getOrderKind(orderId: string): Promise<string> {
  const { rows } = await pool.query('SELECT "orderKind"::text AS kind FROM "order" WHERE id = $1', [orderId]);
  return rows[0].kind;
}

/** Customer payment-status spec: a payment on the order, as a UPI claim waiting for the kitchen (PENDING) or already confirmed. */
export async function seedOrderPayment(orderId: string, options: { amount: number; status: "PENDING" | "CONFIRMED"; reference?: string }): Promise<string> {
  const id = `pay_${Math.random().toString(36).slice(2, 10)}`;
  await pool.query(
    `INSERT INTO payment (id, "organizationId", "orderId", amount, type, method, status, source, reference, "confirmedAt", "updatedAt")
     SELECT $1, "organizationId", id, $2, 'ADVANCE', 'UPI', $3::"PaymentStatus", 'UPI_QR', $4, ${options.status === "CONFIRMED" ? "now()" : "NULL"}, now() FROM "order" WHERE id = $5`,
    [id, options.amount, options.status, options.reference ?? "UTR123456789", orderId],
  );
  return id;
}

/** The kitchen matches a waiting payment: it becomes CONFIRMED. */
export async function confirmOrderPayment(paymentId: string): Promise<void> {
  await pool.query(`UPDATE payment SET status = 'CONFIRMED', "confirmedAt" = now(), "updatedAt" = now() WHERE id = $1`, [paymentId]);
}

/** Kitchen-sheet spec: locks the seeded order's menu selection (the kitchen's list only exists for a final menu) and returns its id. */
export async function lockSeededSelection(orderId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `UPDATE menu_selection SET status = 'FINAL_LOCKED' WHERE "eventId" IN (SELECT id FROM event WHERE "orderId" = $1) RETURNING id`,
    [orderId],
  );
  if (!rows[0]) throw new Error("No menu selection for the order");
  return rows[0].id;
}

/** Kitchen-sheet spec: real meal-plan entries (Lunch on day 3, Dinner on day 4) with a dish each, so the kitchen's list has meals to print. */
export async function seedMealPlan(orderId: string): Promise<void> {
  const meals = [
    { id: `mp1_${orderId}`, type: "LUNCH", offset: 3, item: "Paneer Tikka" },
    { id: `mp2_${orderId}`, type: "DINNER", offset: 4, item: "Dal Makhani" },
  ];
  for (const meal of meals) {
    await pool.query(
      `INSERT INTO meal_plan_entry (id, "orderId", date, "mealType") VALUES ($1, $2, date_trunc('day', now() at time zone 'UTC') + ($3 || ' days')::interval, $4::"MealType")`,
      [meal.id, orderId, String(meal.offset), meal.type],
    );
    await pool.query(
      `INSERT INTO order_item (id, "orderId", "mealPlanEntryId", "itemType", name, "unitPrice", quantity) VALUES ($1, $2, $3, 'MENU_ITEM', $4, 100, 1)`,
      [`oi_${meal.id}`, orderId, meal.id, meal.item],
    );
  }
}

/**
 * #105: the catalog picker specs need these Platterly catalog rows. A local database may never have run `npm run db:seed-catalog` (it had 51 dishes and no
 * ingredients), so insert the ones that are missing and return a cleanup that removes only those; rows already there (seeded, or edited in Ops) are left alone.
 */
export async function ensureCatalogRows(rows: {
  dishes?: { name: string; foodType: "VEGETARIAN" | "NON_VEGETARIAN"; categoryName: string }[];
  ingredients?: { name: string; categoryName: string; unit: string }[];
}): Promise<() => Promise<void>> {
  const dishes: string[] = [];
  const ingredients: string[] = [];
  for (const d of rows.dishes ?? []) {
    const { rows: added } = await pool.query(
      `INSERT INTO system_food_item (id, name, "foodType", "categoryName", "updatedAt") VALUES ('e2e-' || md5(random()::text), $1, $2::"FoodType", $3, now()) ON CONFLICT (name) DO NOTHING RETURNING id`,
      [d.name, d.foodType, d.categoryName],
    );
    if (added[0]) dishes.push(added[0].id);
  }
  for (const i of rows.ingredients ?? []) {
    const { rows: added } = await pool.query(
      `INSERT INTO system_ingredient (id, name, "categoryName", unit, "updatedAt") VALUES ('e2e-' || md5(random()::text), $1, $2, $3, now()) ON CONFLICT (name) DO NOTHING RETURNING id`,
      [i.name, i.categoryName, i.unit],
    );
    if (added[0]) ingredients.push(added[0].id);
  }
  return async () => {
    if (dishes.length) await pool.query("DELETE FROM system_food_item WHERE id = ANY($1)", [dishes]);
    if (ingredients.length) await pool.query("DELETE FROM system_ingredient WHERE id = ANY($1)", [ingredients]);
  };
}

/** Languages specs: the person's chosen language (`null` = English, the default). Pages read it on the next request. */
export async function setUserLocale(email: string, locale: "en" | "te" | "kn" | "ta" | "ml" | "hi" | null): Promise<void> {
  await pool.query('UPDATE "user" SET locale = $2 WHERE email = $1', [email, locale]);
}

/** Languages L2 Staff: the dispatch status saved for a seeded order's event (null until logistics is saved). */
export async function getDispatchStatus(orderId: string): Promise<string | null> {
  const { rows } = await pool.query<{ dispatchStatus: string }>('SELECT l."dispatchStatus" FROM event_logistics l JOIN event e ON e.id = l."eventId" WHERE e."orderId" = $1', [orderId]);
  return rows[0]?.dispatchStatus ?? null;
}

/** Removes every meal (and its dishes) from a seeded order, so "Send Menu for Approval" meets the "Select at least one meal." refusal. */
export async function removeOrderMeals(orderId: string): Promise<void> {
  await pool.query('DELETE FROM order_item WHERE "orderId" = $1', [orderId]);
  await pool.query('DELETE FROM meal_plan_entry WHERE "orderId" = $1', [orderId]);
}
