# Ops ↔ Product Contract (draft v1)

Status: **v1 approved by AJ on 2026-10-05 (open questions answered, see section 13). Implemented: catering, Ops, the signed commands and the billing, library and report calls are built and in use.**

Ops is the control plane. A product (catering today; restaurant, reviews and others later) is a data plane with its own app and its own database. They talk only through this contract. Ops never reads a product database, and a product never reads the ops database.

## 1. Scope

| Owned by ops (own DB) | Owned by each product (own DB) |
|---|---|
| Business directory (one global `businessId`) | All domain data (orders, menus, customers, tables, reviews, ...) |
| Product registry | Team, roles, tenant settings |
| Plans, subscriptions, trials, invoices, GST invoices | Enforcing entitlements (from a local snapshot) |
| Platterly's own Razorpay keys, checkout and webhook | The lock screen (design and text) |
| Messages from Platterly to a business owner | The business's own Razorpay / UPI keys, payment links, receipts, customer invoices |
| Platform notice, platform alerts, cross-product analytics | The business's messages to its own customers |
| Ops staff login, roles and ops audit log | Product audit log |

**Not moved, by AJ's decision:** each kitchen's own Razorpay and UPI. Ops never touches money collected from a business's customers.

## 2. Identifiers

- `businessId`: `biz_<32 hex>`, opaque, never reused. Minted by whichever side creates the business first: the product at self-serve sign-up (it sends the id in `business.signed_up`), or ops when an operator creates a business (it sends the id in `business.provision`). The other side accepts it. Ops is the registry of record: a product can only touch businesses it registered itself, and a second product can join an existing business without changing its name or owner.
- `productKey`: stable lowercase key (`catering`, `restaurant`, ...). Matches the registry and the subdomain.
- `subscriptionId`: ops id for one Business + Product subscription.
- `eventId`: `evt_<32 hex>`, unique per event, reused on retry so receivers can de-duplicate.

A business's email is the human contact, not the join key. The join key is `businessId`.

## 3. Transport and security

Reuse the scheme already shipped in Chunk 25 (`src/modules/webhooks/signing.ts`):

- HTTPS only. JSON body.
- Headers: `X-Platterly-Timestamp` (unix seconds), `X-Platterly-Signature: v1=<hex>` = HMAC-SHA256(secret, `"<timestamp>.<raw body>"`), `X-Platterly-Event-Id`, `X-Platterly-Contract: 1`.
- Requests between ops and a product (both directions) are also bound to where they go (2026-10-20, issue 80): `X-Platterly-Signature: v2=<hex>` = HMAC-SHA256(secret, `"<timestamp>.<METHOD>.<path with query>.<raw body>"`). The host is left out, because ops and a product may reach each other by different addresses. A receiver accepts only a v2 signature made for its own method, path and query, so a captured request can't be replayed against another route or another business id. Signed responses and the publish hook stay v1; the website build's content and picture reads are v2 (2026-11-29, security F12). Build headers with `signedHeaders(secret, id, body, { target: requestTarget(method, url) })` and check with `verifyRequest(secrets, headers, body, { target: requestTarget(request.method, request.url) })` (`packages/contract/src/signing.ts`).
- Reject a timestamp older than 300 seconds. Compare signatures in constant time.
- One shared secret **per product, per direction** (ops→product, product→ops). Stored encrypted. Rotation: two secrets valid at once during a rotation window.
- Private, loopback and metadata addresses refused (existing SSRF guard) unless the product is registered on a trusted internal address. The registry holds a base URL per product and per direction. Same-server hosting sets it to a local address, a separate server sets it to a public HTTPS URL. No code may assume localhost.
- Responses: 2xx accepted. 4xx (except 408/429) is permanent, and so is 501 (not built yet). Other 5xx and timeouts retry at 1m, 5m, 30m, 2h, 12h.
- Every command is idempotent. The same `eventId` or `commandId` twice has the same effect as once.

## 4. Product manifest

Each product publishes a manifest at `GET /api/ops/manifest` (signed). Ops reads it to register the product and to render generic screens.

```json
{
  "contract": 1,
  "productKey": "catering",
  "name": "Catering",
  "version": "2026.10.05",
  "baseUrl": "https://catering.platterly.in",
  "internalBaseUrl": "http://127.0.0.1:3000",
  "entitlements": [
    { "key": "maxCustomers", "type": "limit", "label": "Customers" },
    { "key": "maxOrders", "type": "limit", "label": "Orders" },
    { "key": "multiLocation", "type": "flag", "label": "Multiple locations" }
  ],
  "trial": { "days": 7, "entitlements": { "maxCustomers": 50, "multiLocation": false } },
  "events": ["business.signed_up", "usage.reported", "alert.raised"],
  "messageTemplates": ["welcome_owner", "trial_ending", "payment_failed"],
  "tabs": [{ "key": "overview", "label": "Overview" }, { "key": "team", "label": "Team" }],
  "actions": ["suspend", "reactivate"]
}
```

- `type: "limit"` is a number or `null` (unlimited). `type: "flag"` is a boolean. `type: "text"` is a short string. New types need a contract version bump.
- Ops builds its plan editor from `entitlements`. A new product adds no ops schema change.
- Ops stores the manifest version it last read. A manifest change that removes a key is flagged in ops before it takes effect.

## 5. Entitlement snapshot

The small record a product stores locally and checks on every request. No call to ops on the hot path.

```json
{
  "businessId": "biz_...",
  "productKey": "catering",
  "subscriptionId": "sub_...",
  "version": 17,
  "plan": { "code": "pro", "name": "Pro" },
  "status": "ACTIVE",
  "interval": "MONTHLY",
  "currentPeriodEnd": "2026-11-05T00:00:00Z",
  "trialEndsAt": null,
  "entitlements": { "maxCustomers": 5000, "maxOrders": null, "multiLocation": true },
  "issuedAt": "2026-10-05T09:00:00Z",
  "validUntil": "2026-10-12T09:00:00Z"
}
```

- `status` is one of `TRIALING`, `ACTIVE`, `PAST_DUE`, `LOCKED`, `CANCELLED`.
- `version` only goes up. A product ignores a snapshot with a lower or equal version.
- `validUntil` is when the snapshot stops being trusted unless refreshed. Ops sets it to about 7 days after issue and refreshes it on every push.
- The product stores the snapshot keyed by `businessId`. Catering keeps it next to the `Organization` row it already has.

### What the product does with it

| Check | Rule |
|---|---|
| Can the business use the product? | `TRIALING`, `ACTIVE` and `PAST_DUE` yes. `LOCKED` and `CANCELLED` show the lock screen. |
| Limit | `null` means unlimited. Otherwise block the add when usage is at or above the number (today's `assertWithinPlanLimit`). |
| Flag | `true` or `false` (today's `hasMultiLocationPlan`). |
| Snapshot missing | Treat as `LOCKED`, except right after provisioning (see 6.1). |

### Grace period when ops is down

- After `validUntil` passes with no refresh, the product keeps working for a **grace period (proposed: 5 days)** on the last known snapshot, then shows the lock screen.
- The product also pulls `GET {ops}/api/products/{productKey}/snapshots/{businessId}` on a schedule (proposed: daily) as a backup to ops's pushes.
- A snapshot saying `LOCKED` takes effect at once. Grace only protects against *silence*, never against an explicit lock.

## 6. Commands: ops → product

All are `POST {product}/api/ops/commands`, body `{ "commandId", "type", "businessId", "payload" }`.

| Type | Payload | Product does |
|---|---|---|
| `business.provision` | name, owner email and name, plan snapshot | Creates the tenant with that `businessId`, stores the snapshot. Returns the tenant's local id and sign-in URL. |
| `snapshot.push` | the snapshot | Stores it if `version` is higher. |
| `business.suspend` / `business.reactivate` | reason | Sets the product-level suspended flag. Independent of billing status. |
| `notice.set` | title, message, button (path or https) | Shows the platform notice (replaces today's `PlatformNotice` row). |
| `business.delete` | typed confirmation (the business name), `retentionDays` (default 30) | Suspends the business now and really deletes it after the retention period. |
| `business.restore` | none | Cancels a pending delete during the retention period. |

Reads (GET, signed): `/api/ops/businesses?cursor=` (id, name, status, created, last active, counts), `/api/ops/businesses/{businessId}` (summary for the ops detail page), `/api/ops/health`.

### 6.1 Provisioning order

Ops creates the `Business` and `Subscription` first, then calls `business.provision` with the first snapshot in the same request, so the tenant never exists without one. If provisioning fails, ops retries the same `commandId`.

## 7. Events: product → ops

All are `POST {ops}/api/products/events`, body `{ "eventId", "type", "productKey", "businessId", "occurredAt", "data" }`. Minimal data only, never customer or payment-instrument details.

| Type | Data | Ops does |
|---|---|---|
| `business.signed_up` | owner name and email, business name, optional `backfill: true` | Creates the `Business` if new, a trial `Subscription`, pushes the first snapshot. Raises the "New caterer signed up" alert, except for a repeat, a second product joining, or a `backfill` (a business that existed before the product was linked to ops). |
| `business.updated` | the changed `businessName`, `ownerName`, `contactPhone`, `countryCode` and/or `timeZone` | Updates the directory entry. Sent when a business is renamed in onboarding or settings. `contactPhone` (`+` and 8 to 15 digits) is the number the business's WhatsApp messages go to; the product sends it whenever it changes, and Ops sends billing WhatsApps to it. `countryCode` (IN, US, GB, CA or AU) and `timeZone` (an IANA zone, such as `America/Los_Angeles`) say where the business is (W7); the product sends both whenever either differs from the last ones sent, and never for a business on India's defaults (`IN`, `Asia/Kolkata`), which Ops starts every business on. Ops counts renewal reminder days and the 8 am rule in that zone. An older Ops refuses an event carrying them, so Ops ships first. |
| `usage.reported` | counts (customers, orders, events, users), period | Stores the latest counts for lists and limit warnings. Sent once a day as a backstop and again within about a minute of any total changing (the scheduled job compares each business's counts with the last report; at most one a minute per business). |
| `alert.raised` | severity, code, message | Creates a Super Admin alert (bell, push). |
| `owner.changed` | new owner email | Updates billing contact. |
| `message.requested` | template key, recipient role (`owner`), variables | Sends through ops's mail and WhatsApp (see 9). |

Self-serve signup stays in the product (its own sign-up page). The product tells ops, ops creates the business and subscription, then pushes the snapshot. Until the first snapshot arrives the product treats a just-signed-up tenant as `TRIALING` with the manifest's default trial entitlements, for at most a few minutes.

## 8. Subscriptions and billing (ops)

Decisions by AJ (2026-10-05):

- One **Subscription per Business + Product**. Separate invoice per product.
- A failed payment locks **only that product**.
- Bundles with discount: **later**. Do not build a Bundle entity yet.
- Same billing interval for all products now, but the interval is stored **on the Subscription**, so it can change later without a migration.
- Only Platterly's own money is collected here (Platterly's Razorpay). Kitchen money is out of scope.

Ops tables (new database; names are a proposal):

| Table | Holds |
|---|---|
| `product` | key, name, hosts, status, last manifest version and secrets reference |
| `business` | id, name, GST details, billing contact |
| `plan` | `productKey`, code, name, trial flag and days, prices per interval, GST percent, highlights, `entitlements` (JSON of key to value), active flag |
| `subscription` | business, product, plan, status, interval, trial end, period start and end, pending plan and interval, Razorpay ids |
| `subscription_payment` | per charge: amounts, GST split, Razorpay ids, invoice number, period, frozen invoice snapshot |
| `platform_billing_profile` | Platterly's seller details (moves unchanged) |
| `platform_notice` | notice text (moves unchanged) |
| `ops_user`, `ops_audit_log` | ops staff login and audit trail |
| `outbound_command`, `inbound_event` | delivery logs, retries, de-duplication |

Lifecycle:

| From | To | Cause |
|---|---|---|
| (new) | `TRIALING` | Signup |
| `TRIALING` | `ACTIVE` | First payment |
| `TRIALING` | `LOCKED` | Trial ended, no payment |
| `ACTIVE` | `PAST_DUE` | Renewal charge failed (retries run) |
| `PAST_DUE` | `ACTIVE` | A retry or manual payment succeeds |
| `PAST_DUE` | `LOCKED` | Retries exhausted or period end plus grace passed |
| `LOCKED` | `ACTIVE` | Payment succeeds on the subscribe page |
| any | `CANCELLED` | Owner cancels, or Super Admin cancels |

Every transition pushes a new snapshot (higher `version`). Downgrades chosen mid-period apply at the next payment, as today.

### 8.1 Checkout and the lock screen (revised by AJ, 2026-10-05)

The owner-facing billing screens **stay in the product** (catering's Settings → Subscription and `/subscribe`). Ops holds the data and the money; the product asks ops for it over a signed server-to-server **billing API** (product → ops, signed with the product's event secret, scoped to one `businessId` the product registered). Ops never shows its own pages to a kitchen owner.

| Product asks ops to | Ops does |
|---|---|
| List the plans on sale for this product | Returns each plan with price, GST, highlights, interval options |
| Show this business's subscription, payment history and invoices | Returns them (invoice data is the frozen snapshot, so the product can render the PDF with its own design) |
| Start checkout for a plan and interval | Creates the Razorpay order with Platterly's keys, writes a PENDING payment, returns the order id and public key id |
| Verify a checkout the owner just completed | Checks Razorpay's signature, confirms the payment once (also done by ops's own webhook), issues the invoice number, moves the subscription to `ACTIVE`, pushes a snapshot |
| Schedule or cancel a downgrade | Records it; it starts at the next payment |

1. The product shows the **lock screen** when the snapshot is locked (by status, by its own dates, or after the grace period).
2. Its plan chooser (the existing page) loads plans from ops and opens Razorpay Checkout with the order ops created.
3. When the owner pays, ops confirms (checkout verify or its webhook, whichever comes first), pushes the new snapshot, and the product lifts the lock.

Platterly's Razorpay keys and webhook (`/api/webhooks/razorpay-platform` today) move to ops. Each kitchen's own Razorpay and UPI stay in catering.

### 8.2 The snapshot decides time-based locks itself

A snapshot carries `trialEndsAt` and `currentPeriodEnd`. A product treats `TRIALING` with a passed `trialEndsAt`, or `ACTIVE` with a passed `currentPeriodEnd`, as locked on its own. This is today's `billingLockReason`, so a trial or paid period ends at the right minute even if ops is down. Ops's scheduled job still refreshes snapshots and writes the new status.

**Paid grace (AJ, 2026-10-12).** An `ACTIVE` subscription whose `currentPeriodEnd` has passed is *not* locked at once: the product keeps full access for `PAID_GRACE_DAYS` (7) days and shows a Grace card; `evaluateAccess` returns `paymentGraceEndsAt`. After the grace the lock applies. Ops's `sweepExpired` uses the same rule and sends the `plan_grace` and `plan_locked` notices. Trials have no grace.

### 8.3 Cutover flag

Step 6 ships behind a flag (`OPS_BILLING`, off by default). Off means catering behaves exactly as before (plan rows). On means ops is the source of truth: a business with no snapshot yet gets the manifest's trial defaults for a short time, then is treated as missing. Step 8 removes the flag and the old code.

## 9. Messages from Platterly to the business owner

- Products never send these themselves. They emit `message.requested` with a template key and variables. Ops renders the template in that product's email design, sends via ZeptoMail (and WhatsApp when connected), and logs it.
- Ops itself sends billing messages (payment receipts, failed payment, trial ending) because it owns the facts.
- Ops also sends some messages on WhatsApp, to the business's number from `business.updated.contactPhone`: `payment_received`, `plan_renewal_due`, `autopay_upcoming`, `autopay_today`, `autopay_failed`, `plan_grace`, `plan_locked`. A product never sends these itself. Only to businesses in India, the UK and Australia (`usesWhatsApp()` in the country file, W8): for a business in the US or Canada the WhatsApp row is logged as skipped and the owner gets the email only.
- A business's messages to **its own customers** stay in the product with the business's own channels. Ops is never in that path.

## 10. Versioning and compatibility

- `X-Platterly-Contract: <n>` on every call. A product and ops each declare the range they support in the manifest and registry.
- Additive changes (new optional fields, new event types) do not bump the version. Receivers ignore unknown fields.
- A breaking change bumps the version and ops speaks both versions to each product until it upgrades.
- The shared contract package (types, signing, verification) is the only place these shapes are defined.

## 11. Mapping from today's catering schema

| Today (catering DB) | After |
|---|---|
| `SubscriptionPlan` (code, prices, GST, highlights, limits columns, `multiLocation`) | Ops `plan`. Limit columns become `entitlements` JSON: `maxUsers`, `maxEvents`, `maxOrders`, `maxKitchens`, `maxStores`, `maxCustomers`, `maxMenuLinks`, `maxStorageMb`, `maxReports`, `maxWhatsappMessages` (limits) and `multiLocation` (flag). |
| `Subscription` (history rows per organization) | Ops `subscription` (current) plus history. Catering keeps only the latest snapshot. |
| `SubscriptionPayment` and invoice numbers | Ops `subscription_payment`. Invoice numbers keep their format and continue the sequence. |
| `PlatformBillingProfile`, `PlatformNotice` | Ops, unchanged. |
| `limits.ts` (`assertWithinPlanLimit`, `hasMultiLocationPlan`) | Stays in catering, reads the snapshot instead of the plan tables. |
| `/super/*` pages | Ops app. Removed from catering last. |
| `Organization` | Gains `businessId` (external reference) and the snapshot. |

Existing data: every current `Organization` gets a `businessId`, and its current subscription and payment history are copied to ops. Invoice numbers must not restart or duplicate.

## 12. Order of work

| Step | What | Done when |
|---|---|---|
| 1 | This document approved | AJ signs off |
| 2 | Shared contract package (types, signing, verification) with tests. **Built: `packages/contract`, plain folder, 30 tests.** | Both sides import it |
| 3 | Ops app and ops DB with registry and business directory, no billing yet. **Built: `apps/ops`, `ops.localhost:3200`, DB `platterly_ops`.** | A product registers and ops lists its businesses |
| 4 | Catering admin API (manifest, commands, reads) and event emitter. **Built: `src/modules/ops-link`, `/api/ops/*`, outbox, `organization.businessId`.** | Ops shows live catering data without touching its DB |
| 5 | Snapshot in catering, `limits.ts` reads it, lock follows it (plan tables still the source). **Built: `src/modules/ops-link/entitlements.ts`.** | Behaviour unchanged, tests green |
| 6 | Move plans, subscriptions, payments and invoice numbering to ops (sub-steps 6a to 6e below) | Catering has no plan tables in use |
| 7 | Move Platterly's Razorpay checkout and webhook, GST invoices, platform messages and notice. **Billing parts built in 6d. Messages and notice built: section 21.** | Subscribe flow works through ops |
| 8 | Remove `/super` from catering, drop old tables. **Built in four parts: 8a/8b business lifecycle (section 22), 8c reports and dashboard (section 23), invoice numbering by product (section 24), 8d `/super` removed from catering (section 25). The `OPS_BILLING` flag and the old tables stay until the cutover (section 25).** | Ops is the only admin |

Each step ships on its own and is tested against a copy of the dev DB first. The old path keeps working until its replacement is verified.

## 13. Decisions on the open questions (AJ, 2026-10-05)

| # | Question | Decision |
|---|---|---|
| 1 | Grace period after `validUntil` | **5 days.** An explicit `LOCKED` snapshot still applies at once. |
| 2 | Same-server or public hostnames | **Same server now, separate servers possible later.** The registry stores one base URL per product and per direction. It is a setting, never assumed to be localhost, so moving a product to another server changes a registry value only. Calls on a separate server use HTTPS and the same signing. |
| 3 | Ops staff login | **Separate ops accounts**, not shared with product logins. |
| 4 | `business.delete` | **Ops-initiated only, with a typed confirmation, and a retention period** before the product really deletes. Length of the retention period is still to set (proposed: 30 days, during which the business is suspended and restorable). |
| 5 | Razorpay webhook for Platterly's own plans | **Moves to the ops host** (`ops.platterly.in/api/webhooks/razorpay`) at step 7. |

| 6 | Trial entitlements before the first snapshot | **The manifest's `trial` defaults** (`days` and `entitlements`). |
| 4b | Retention length | **30 days**, suspended and restorable (`business.restore`). |

| 7 | Dev address of the new ops app | **`ops.localhost:3200`.** The old `ops.localhost:3000` is not kept: it stops working at step 8 when `/super` leaves catering. Dev ports: catering 3000, site 3100, ops 3200. In production Nginx routes `ops.platterly.in` to the ops app. |

No open questions remain for v1.

## 14. What the catering side does today (step 4)

Switched on by four environment variables, all unset by default (then every `/api/ops/*` route answers 404 and nothing is sent):

| Variable | Meaning |
|---|---|
| `OPS_BASE_URL` | Where ops listens, for example `http://127.0.0.1:3200`. Events go to `<it>/api/products/events`. |
| `OPS_EVENT_SECRET` | Catering signs events and replies with it (ops shows it as "the product signs events with"). |
| `OPS_COMMAND_SECRETS` | Ops signs commands and reads with it. Comma separated, so the old and the new secret both work during a rotation. |
| `OPS_PRODUCT_KEY` | The key ops registered the product under. Default `catering`. |

- **Routes** (all signed, any host, so ops can use whatever address the server has): `GET /api/ops/manifest`, `GET /api/ops/health`, `GET /api/ops/businesses` (cursor paging, summaries only), `GET /api/ops/businesses/{businessId}` (summary and usage counts), `POST /api/ops/commands`.
- **Commands done:** `snapshot.push` (stored in `ops_snapshot`, only a higher version replaces it; not yet read by anything, step 5 does that), `business.suspend` and `business.reactivate` (map to the existing tenant status; a deactivated business answers 409 and is never lifted). A repeated `commandId` returns the stored answer and runs once.
- **Commands answered 501 `not_supported_yet`:** `business.provision`, `notice.set`, `business.delete`, `business.restore`. Provisioning and the notice come with billing (steps 6 and 7); deletion needs its own review because it removes a kitchen's data.
- **Events sent:** `business.signed_up` (at sign-up, and a catch-up with `backfill: true` for every business that existed before), `business.updated` (rename), `usage.reported` (customers, orders, events, users: the first run of each UTC day, and again whenever a total has changed, at most one a minute per business; this needs the scheduled job running, so locally run `npm run cron:local`). A business with no known owner email is skipped until it has one.
- **Outbox:** events are written to `ops_outbox` first, sent at once on a best-effort basis, and retried by the scheduled job (`/api/cron/daily`, 1m, 5m, 30m, 2h, 12h, then given up). Each run sends at most 50, so a first catch-up of many businesses takes a few runs. Run the cron every minute or two.
- **Business id:** `organization.businessId` (`biz_` plus 32 hex), added by a default on the column, so every creation path gets one and existing businesses were filled in by the migration.
- **Not done yet:** a scheduled clean-up of old outbox and command rows (a new bulk delete needs AJ's approval under `docs/data-safety.md`), and an alert emitter.

## 15. How catering reads entitlements today (step 5)

Every plan limit, the multiple-locations flag and the lock now ask one place, `getEntitlements(organizationId)` in `src/modules/ops-link/entitlements.ts`. It has two sources, in this order:

| Order | Source | When |
|---|---|---|
| 1 | The snapshot ops pushed (`ops_snapshot`, found by `organizationId`) | The ops link is on and a valid snapshot exists |
| 2 | The kitchen's own Subscription and Plan rows, shaped the same way (`source: "plan"`) | Otherwise. This is what every kitchen uses until ops issues snapshots (step 6), so behaviour is unchanged. |

- **Callers moved:** `assertWithinPlanLimit` and the multiple-locations checks (`limits.ts`), the team seat limit (`getSeatUsage`), the lock redirect to `/subscribe` (`requireActiveOrganization`), the public API's `ACCOUNT_LOCKED`, and the public storefront and sitemap (`getPublishedTenantBySlug`, `listPublishedTenantSlugs`, which use one snapshot query for all kitchens).
- **Not moved (display only, billing screens):** the Settings subscription page, `/subscribe`, invoices, the sidebar trial card and the Super Admin plan views still read the plan rows. They move with billing in steps 6 and 7.
- **Derived status:** an ended trial or paid period is `LOCKED`, a cancelled or expired plan is `CANCELLED`, a running trial is `TRIALING`, anything else `ACTIVE`. A kitchen with no subscription stays open (as before) without the multiple-locations flag.
- **Grace:** a snapshot past `validUntil` keeps working for 5 days (`stale`), then locks. An explicit `LOCKED` or `CANCELLED` applies at once.
- **A damaged stored snapshot is ignored** (and logged), so a bad push can never lock every kitchen by accident.
- **Purge:** `OpsSnapshot` is exempt from "Delete All Data" (it is the kitchen's standing with Platterly, not its data).
- **Not tested end to end:** a snapshot lock through a real browser session. The lock decision itself is covered by unit tests, and the existing Playwright suite covers the lock redirect from plan rows.

## 16. Step 6 sub-steps

| # | What | Done when |
|---|---|---|
| 6a | Date rules inside the snapshot, ops cron, ops-to-product command outbox with retries. **Built.** | Contract and ops tests pass |
| 6b | Ops plans, subscriptions, staff screens, snapshot issuance and pull; catering's daily pull and the `OPS_BILLING` flag. **Built** (the billing profile moves in 6d with invoices). | A plan change in ops changes a kitchen's limits |
| 6c | One-time import from catering, with dry run and reconciliation. **Built and applied to the dev data** (`npm run ops:import-catering`). | Rehearsed, reconciled, catering unchanged |
| 6d | Ops billing API (section 8.1), Razorpay checkout, webhook, invoice numbering and snapshots. **Built.** Monthly auto-pay (Razorpay Subscriptions) added 2026-10. | Tested with mocked Razorpay, and one-time payments in Razorpay test mode |
| 6e | Catering cutover behind `OPS_BILLING`: Settings, `/subscribe`, sign-up trial, `/super` plan screens point to ops. **Built; the flag is off.** | Full suite green with the flag on and off |

AJ's answers (2026-10-05): only dev and test data exists; the 24 dev businesses with no owner email stay on their plan rows and get no ops subscription.

## 17. What exists after 6a and 6b

**Ops (`apps/ops`)**

| Piece | Behaviour |
|---|---|
| Plans (`/plans`) | Per product. One plan per product can be Featured ("Most popular on the website"): only an active, non-trial plan with a monthly price; featuring one clears the other in the same transaction (a partial unique index, `plan_one_featured_per_product`, backs it up), and retiring it, making it the trial or removing its monthly price clears the flag. Entitlements are validated against the product's manifest, so an unknown key or a wrong type is refused. Saving a plan sends a fresh snapshot to every business on it. A retired plan cannot be assigned. |
| Subscriptions (business page) | Assigning a plan ends the current subscription and starts a new one in one transaction; history is kept; the database allows only one current row per business and product. A trial plan starts `TRIALING` with its end date; a plan assigned by hand starts `ACTIVE` with no period end, so it never locks by itself (as before). |
| Trial at sign-up | A brand-new business (not a backfill) starts on the product's active trial plan and gets its first snapshot. No trial plan configured: nothing is created. |
| Snapshot issuance | Version per business and product (`business_product.snapshotVersion`), only ever rising. Sent as a `snapshot.push` command through the outbox. Refreshed daily by the cron. A product can also pull it: `GET /api/products/{key}/snapshots/{businessId}` (signed by the product, reply signed by ops; 404 for a business the product did not register). |
| Command outbox | Commands are written first, sent at once, retried by the cron (1m, 5m, 30m, 2h, 12h). The reply must be signed by the product to count. 501 and other 4xx fail at once. |
| Cron `/api/cron` (`CRON_SECRET`) | Marks ended trials and paid periods `LOCKED`, refreshes old snapshots, sends due commands. Call it every minute or two. |

**Catering**

- Pulls any snapshot that is missing or older than a day, once a day, from the scheduled job (`ops_pull` remembers a 404 so it is not asked every minute).
- `OPS_BILLING=1` makes a stored ops snapshot decide limits and the lock. Off (the default), catering reads its own plan rows exactly as before, however many snapshots it has stored. Ops and catering therefore cannot disagree in a way kitchens can feel until the flag is turned on in 6e.

## 18. The catering import (6c)

`npm run ops:import-catering` in `apps/ops`: dry run by default, `-- --apply` commits. Source: the catering database (`CATERING_DATABASE_URL`, else `DATABASE_URL` in the repo root `.env`); target: the ops database.

- **Catering is only read.** The source connection is a read-only transaction, so the database itself refuses any write; the invoice sequence is read with `SELECT` (never `nextval`), so catering's numbering is not advanced. A test proves both, and the live apply was checked by fingerprinting catering's plan, subscription, payment, billing-profile and organization rows and its invoice sequence before and after: identical.
- **What moves:** every plan (limit columns become the entitlement JSON), every subscription row (history kept) for businesses ops already knows, every PAID plan payment with its frozen invoice snapshot, and the billing profile. Abandoned or failed checkouts (PENDING, FAILED) are not carried over. Businesses ops does not know (no owner email) stay in catering only.
- **Safe to repeat.** Every row has an id derived from its catering id and is inserted only if missing, so a second run changes nothing and never overwrites what staff edited in ops. A business that already has any subscription in ops is left alone, and so is a plan or billing profile ops already has.
- **Checked before anything is kept.** The import runs inside one transaction and then reconciles: each plan and subscription is compared field by field, money is summed both ways (total, GST, amount before GST), invoice numbers are compared as sets, and there must be at most one current subscription per business. Any difference rolls everything back. Inconsistent source data (a paid payment with no invoice number, amount plus GST not equal to the total, a missing plan, a limit the manifest does not declare) stops the import before it writes.
- **Invoice numbers never repeat.** After the commit, ops's `subscription_invoice_seq` is raised to catering's current value, and it never moves backwards.
- **Dev run (2026-10-05):** 3 plans, 28 subscriptions (27 businesses), 0 payments, the billing profile; invoice sequence 263. 24 businesses without an owner email were left out.

**Test isolation lesson.** The ops tests share the dev database, and once real data was imported a global scheduled run in a test (sweep, snapshot refresh, command delivery) locked real trials and pushed 27 snapshots to the live catering app. Fixed: those jobs, and the cron (`?product=<key>`), now accept a product key, every test passes its own, and a check after the suite showed ops and catering unchanged. Catering's 27 stray `ops_snapshot` and `ops_command` rows from that run were removed and its fingerprint matched the before state again.

## 19. The billing API and payments in ops (6d)

Platterly's own Razorpay keys (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) now live in the ops environment; unset means checkout answers "not switched on yet". A kitchen's own Razorpay and UPI stay in catering. Catering's code was not changed in 6d.

**Routes a product calls** (all under `/api/products/{productKey}/`, signed by that product, answers signed by ops, the business must be one the product registered, otherwise 404):

| Route | Does |
|---|---|
| `GET billing/plans` | Plans on sale for the product, GST worked out |
| `GET businesses/{id}/billing` | Current subscription, history, paid payments, whether online payment is on |
| `POST businesses/{id}/billing/checkout` | `{planId, interval, buyer}`: creates the Razorpay order (total with GST, in paise) and a PENDING payment that remembers the buyer's name, address and GSTIN |
| `POST businesses/{id}/billing/verify` | Checks Razorpay Checkout's signature and confirms the payment once. `{razorpaySubscriptionId, failed: {reason, detail}}` reports an auto-pay setup the checkout window saw declined or not finished |
| `POST` / `DELETE businesses/{id}/billing/downgrade` | Schedules or cancels a lower plan that starts at the next payment |
| `GET businesses/{id}/billing/payments/{paymentId}` | The frozen invoice (numbers, GST split, seller and buyer as they were), so the product prints it with its own design |
| `POST businesses/{id}/billing/autopay/pause` | "Pause subscription": Razorpay stops charging; the paid days run out as usual |
| `POST businesses/{id}/billing/autopay/resume` | "Resume": auto-pay on again (refused once the paid days have ended) |
| `POST businesses/{id}/billing/autopay/cancel` | "Cancel subscription": Razorpay stops charging now and it cannot be resumed (set up again from the plans page); the paid days run out as usual. Refused while a lower plan is waiting. Staff are notified and emailed |

**Monthly auto-pay (2026-10).** A checkout with `autoPay: true` and `interval: "MONTHLY"` answers `{ kind: "subscription", razorpaySubscriptionId, ... }` instead of an order; the product opens Razorpay with `subscription_id` and verifies with `razorpaySubscriptionId`. The first charge is taken at once and starts a fresh 30 days, so catering offers it to a kitchen on the same plan only once its paid days have ended. Verify answers `status: "PAID"` when that charge is confirmed; otherwise ops waits for the webhook. Every later charge reaches ops by Razorpay's `subscription.charged` webhook. `BillingView.subscription.autoPay` says `{ status, nextChargeAt }`. All additive: the contract stays version 1, and a product that never sends `autoPay` keeps getting orders.

**Razorpay webhook:** `POST /api/webhooks/razorpay` on the ops host (events `payment.captured`, `payment.failed`, and the `subscription.*` events for auto-pay). Each signed event is kept in the payment log (`razorpay_event`) before it is applied, and an event id is applied once. Any failure to verify answers the same 401; a valid event is always answered 200 so Razorpay stops retrying; a captured amount that is not the order's total is ignored.

**Confirming a payment** (checkout verify or webhook, whichever is first; the other changes nothing):
- one payment is one period (30 days or 365) and exactly one invoice, even under concurrent calls;
- renewing the same plan early adds on top of what is left; a different plan, or a lapsed business, starts today and ends the old subscription (history kept); a scheduled downgrade is cleared by renewing;
- the invoice number is `<prefix><initials>-<yy>-<mm>-<n>` from the shared sequence, which continues from catering's 263, never repeats;
- GST: same state as Platterly is CGST + SGST, another state IGST, unknown a single GST line; the seller, buyer and GST split are frozen into the payment;
- a fresh snapshot goes to the product afterwards; if that fails the payment still stands and the cron retries.

**Staff screens:** `/billing` (seller details, invoice prefix and note, Razorpay status, payments received, a preview of the next invoice number) and `/payments/{id}` (the frozen invoice).

**Form behaviour:** React clears uncontrolled form fields after a form action even when it only reports a validation error. The ops forms use `useFormAction`, which keeps what was typed.

## 20. The cutover, behind `OPS_BILLING` (6e)

With `OPS_BILLING` off (the default, and how the dev server runs today) catering behaves exactly as before. With it on (and the ops link configured), ops is the source of truth:

| Screen or path | With the flag on |
|---|---|
| Lock screen and plan chooser (`/subscribe`) | Plans, prices and the current subscription come from ops; checkout, verify and downgrade go through the billing API. If ops cannot be reached the page says billing is unavailable instead of showing stale plans. The lock itself still follows the snapshot, so ops being down never locks anyone out early. |
| Settings → Subscription | Same page, filled from ops. Plan limits come from the snapshot. History rows lose their per-row PDF (that PDF is made from a catering row); real payments, with their invoices, are listed under Payments. |
| Plan invoice PDF | Same layout, printed from ops's frozen invoice. |
| After paying | Catering verifies with ops, then pulls the new snapshot at once, so the lock lifts immediately. |
| Sign-up | No local trial subscription. Ops starts the trial when it hears of the sign-up and sends the snapshot. Until it arrives the kitchen runs on the manifest's trial defaults for 24 hours (then it counts as missing and locks). |
| A kitchen with no snapshot but its own subscription rows | Stays on those rows (ops has not issued for it yet). |
| Sidebar trial card | Follows the snapshot's trial dates. |
| Super Admin: plans, assigning a plan, billing details | Shows "managed in Platterly Ops now"; the actions themselves refuse (`guardNotManagedByOps`), so the two copies can never disagree. |

**To switch on** (a checklist, in this order): back up catering's database; in `apps/ops` run `npm run ops:import-catering` (dry run) then `-- --apply` again right before the cutover (it picks up plans, subscriptions and payments made since, and raises ops's invoice sequence to catering's current value, which matters because catering's own invoices keep using the shared numbers until then); set `RAZORPAY_*` in ops and register `/api/webhooks/razorpay` there; set `OPS_BILLING=1` for catering and restart it; check a sign-up, `/subscribe` and Settings → Subscription. **To roll back:** unset `OPS_BILLING` and restart; catering reads its own rows again (anything paid through ops meanwhile must be re-imported or recorded by hand).

**Known gaps until step 8** (when the old code and tables go): the Super Admin dashboards and the Subscriptions analytics still read catering's own plan rows, so they go stale once the flag is on; history-row PDFs as above. (Plan-change emails are now sent by ops: section 21.)

**Verified live (2026-10-05, throwaway kitchen):** with the flag on, a new kitchen signed up, ops started its trial and pushed the snapshot, Settings → Subscription showed the trial from ops (7 days, unlimited limits), `/subscribe` showed ops's Premium plan at ₹3,000 + 18% GST with "Online payment is not switched on yet" (no Razorpay keys), and the Super Admin plan and billing screens showed the managed-in-Ops banner. The throwaway kitchen and its ops records were removed.

## 21. The sidebar notice and owner messages (step 7)

Both are behind `OPS_BILLING`, like everything else in the cutover. Off, catering behaves exactly as before.

**Sidebar notice.** Ops (`/notices`) keeps one notice per product (`product_notice`). Saving it queues one `notice.set` per business of that product through the command outbox (dedupe key holds the notice's version, so it is queued once) and tries to send at once. The scheduled job (`/api/cron`, `noticesQueued`) queues it again for any business that joined later, so a new kitchen gets the current notice within a minute or two. The screen shows how many were delivered, are waiting, or failed. Ops enforces catering's limits (title 80, message 240, button label 30, link 500; the contract allows more) and the same link rule (`/path` or `https://`). Catering stores what arrives in `ops_notice` (per business, no foreign key) and, with the flag on, reads that instead of the single `platform_notice` row; a business ops never sent a notice to sees none (the trial card decides). The old `/super/notice` form shows "managed in Platterly Ops" and its action is refused. A repeated command is applied once; a notice over catering's limits or with a bad link is answered 400 (ops marks it failed and shows it).

**Owner messages.** Products never send Platterly's own emails. Ops owns the wording and design (`apps/ops/src/modules/messages`): templates `welcome_owner`, `trial_ending` (3 and 1 day), `trial_ended`, `payment_received`, `payment_failed`, `plan_changed`. A product asks with `message.requested` (template key plus text or number variables); an unknown template or a missing variable is answered 202 with the reason on the event. Variables are always escaped. Every message is written to `message_log` first (so a send that fails is retried from the stored template and variables at 1m, 5m, 30m, 2h, 12h), then sent through ZeptoMail. With no `ZEPTOMAIL_TOKEN` in ops, or no owner email, the message is logged as `skipped`. A dedupe key makes the same fact send once (a retried event, a repeated webhook, a daily sweep).

| Message | Sent by | When |
|---|---|---|
| `welcome_owner` | catering asks (`message.requested`, once per business, only with the flag on) | right after sign-up |
| `payment_received` | ops | a payment is confirmed (once per payment) |
| `payment_failed` | ops | Razorpay says a payment failed (once per payment) |
| `trial_ending` | ops cron | 3 days and 1 day before the trial ends |
| `trial_ended` | ops cron | when the sweep locks the trial |
| `plan_changed` | ops | a plan other than the sign-up trial is assigned |

With the flag on, catering's own trial-ending and paid-plan-ending emails and bell notices (`runDueNotifications`) are skipped, because the local subscription rows they read are no longer the truth.

**Known gaps (step 8 or later):** the in-app bell for "your trial is ending" is not recreated from ops (the email is); a notice command retried after a newer one could briefly show the older text (commands carry no version; retries are rare and stop after 12 hours); `welcome_owner` is queued behind the sign-up event, so if ops is down for sign-up and back for the welcome request only, the welcome is answered 202 and not repeated; WhatsApp delivery waits for Chunk 21; ops's cron must run (the same `/api/cron` call as before) for retries, trial notices and late notices.

## 22. Step 8a and 8b: managing a business from ops

AJ chose (2026-10-05) to close the gaps in ops first and only then remove `/super`, and to keep the old catering plan tables for now (no table is dropped). New commands are additive (no contract bump): `business.update` (name, owner first/last name, owner email, phone, slug; at least one) and `provider.set` (channel `whatsapp` or `email`, connected true or false). `business.provision`, `business.delete` and `business.restore`, which answered 501, are now built.

| Operator action in ops | Command | What catering does |
|---|---|---|
| New business (`/businesses/new`) | `business.provision` | Creates the kitchen record under ops's `businessId` with a placeholder public link and the first snapshot; a repeat of the same id answers the same kitchen. Like the old "create caterer" it creates the Organization only: the owner signs in through the normal sign-up. |
| Change details (business page) | `business.update` | Updates the profile through the same code as before (audited, tells ops about a rename); the slug uses the Super Admin override (409 if taken, 400 if badly formed). |
| (Account saves a billing profile) | `billing_profile.set` | Additive. Payload `{ profile }`: the business's billing profile for this product, with its `version`. The product keeps a read copy (`organization_billing_profile`), replaces it only with a newer version, ignores another product's profile, and never changes the business name from it. Ops sends it only for a save made in the Account, one per version, with the usual retry. |
| Suspend / Reactivate | `business.suspend` / `business.reactivate` | As before. |
| Delete / Restore | `business.delete` / `business.restore` | Delete needs the business name typed (checked in ops and again in catering), suspends the kitchen and writes an audit entry; restore reactivates it. **Nothing is removed**: no data is deleted, now or after the 30 days. Ops shows "pending delete" and the date. The final removal of a business's data is not built and needs AJ's decision, because catering has never hard-deleted a kitchen. |
| Message providers | `provider.set` | Connects or disconnects WhatsApp or Email for the kitchen (disconnecting also switches it off and tells the team). |

Ops creates the business and its trial first, then sends the first snapshot inside `business.provision` (never a separate `snapshot.push` to a kitchen that does not exist yet). Ops's own status (Suspended, Pending delete, Active) changes only once the product confirmed the command; a command that could not be reached is queued and the screen says so; a refusal shows the product's reason (a taken link, a mismatch). Catering's manifest now lists the actions `update`, `slug`, `provider`, `delete`, `restore`, and ops shows the slug and provider controls only for a product that declares them.

**The dashboard and reports** moved in section 23; the Super Admin notification bell is replaced by Ops's own alerts (section 25).

## 23. Reports and the Overview (step 8c)

AJ chose (2026-10-05) to build a signed read endpoint and the ops screens, and to leave no admin page in catering.

**A report is a display-ready document** (`packages/contract/src/reports.ts`): a list of blocks, each a row of tiles, a bar list, a table or a text block, with every value already formatted by the product (currency, dates, percentages). Ops therefore shows any product's reports without knowing what an order or a recipe is, and a new product only has to publish its own. The document is checked before it is shown: known block types only, plain text and numbers only, capped sizes (40 blocks, 500 rows, 12 columns), so a product can never make ops render markup or an unbounded page.

| Piece | Where | What it does |
|---|---|---|
| `GET {product}/api/ops/reports/{key}?from=YYYY-MM-DD&to=YYYY-MM-DD` | catering `/api/ops/reports/[key]` | Signed like every ops read (401 unsigned, 404 with the link off or an unknown report, 400 on a bad date). The answer is signed with the event secret. |
| `reports` in the manifest | `ProductManifest.reports` (optional) | The reports a product offers, as `{key, label}`. Older manifests without it stay valid. Catering lists Sales, Events, Finance, Inventory and Storefront. |
| Ops screen `/reports` | `apps/ops` | Product and period filters (this month, last month, this or last financial year April to March, all time, or a custom from/to), one tab per report the product lists, plus **Subscriptions** and **Sign-ups**, which ops builds from its own records. **Download as CSV** exports the report on screen. |
| Ops Overview `/` | `apps/ops` | Businesses by state, new this week, paying / trial / locked subscriptions, trials ending within a week, and one row per product with the usage its businesses last reported. Replaces the old Super Admin dashboard. |

The catering reports are the same figures the Super Admin reports showed, added up across every kitchen. **What changed on purpose:** no customer name leaves catering (the contract's rule that products send minimal data only), so the "biggest events" and "biggest balances" tables show the order number and the kitchen, not the customer; the Storefront report no longer lists recent visitors (it never did at platform level). **Not carried over:** the Excel (`.xlsx`) export of platform reports; CSV is there. The Subscriptions arithmetic (MRR, ARR, churn, trial conversion) is the catering code ported to ops with its tests, reading ops's own subscriptions and payments.

## 24. Invoice numbering by product

AJ chose (2026-10-05): the seller's tax details stay **one shared profile** (legal name, GSTIN, PAN, SAC, state, address, note: Billing screen), and **numbering follows the product**. Each product has its own **invoice prefix** (unique across products, 1 to 6 letters or digits) and its own **running number** (`invoice_counter`), so catering's invoices run `FP...-1, -2, -3` whatever another product issues. The format is unchanged: prefix, the business's initials, year, month, number. The number is taken inside the transaction that confirms the payment (so a payment that fails to confirm leaves no gap, and two payments at once get different numbers). A new product gets a prefix derived from its key (`CAT`, `CAT2` if taken) and a counter at zero; the prefix is edited on the product's page, and the Billing screen lists each product's next number. The seller profile's prefix is now only a fallback for a product with none.

**Issued invoices are untouched.** The migration gives catering the prefix it already used and starts its counter at the number the old shared sequence had reached (263 in dev), so nothing is renumbered or repeated. The old shared sequence `subscription_invoice_seq` is left in the database, unused, for rollback. The catering import now raises the **product's** counter to catering's last number (never backwards), so run it again right before the cutover as before.

## 25. Step 8d: `/super` is gone from catering

Catering has no admin page left. Removed: the whole `/super` tree (sign-in, dashboard, caterers list and detail, plans, billing details, sidebar notice, reports and their export), `requireSuperAdmin`, the Super Admin bell and push alerts (`notifySuperAdmins`: ops raises its own alert when a business signs up, and staff make every other change themselves in ops), the old product nav registry, and the Super Admin tests and e2e specs (their ops equivalents are in `apps/ops`). On the ops host this app now answers 404 for everything except `/api/health`; `/super/*` on the catering host is a 404. Platform staff sign in to Platterly Ops only.

**Kept on purpose, until the cutover:** the `OPS_BILLING` flag and the old billing code and tables (plans, subscriptions, payments, invoice numbering, the seller profile, the sidebar-notice row) stay, because removing them is the production switch-over itself and takes away the rollback: with the flag off, catering still runs on its own plan rows, which are now edited only through the import from ops (or by hand in the database). The `user.isSuperAdmin` column stays (no data is dropped); nothing reads it. When the cutover has been done and watched, the flag and those tables can go in one reviewed migration.

**What an operator can no longer do in catering, and where it is now:** create or edit a caterer, change its link, suspend, reactivate, delete, connect a provider, assign a plan, edit plans and the seller's billing details, set the sidebar notice, read the platform reports: all in Platterly Ops (sections 6, 7, 22, 23 and 24).

## 26. The website content (platterly.in)

The marketing site is not a product (no businesses, plans or snapshots), but its text is managed in Ops under **Website**: the notice bar, contact information, What's new, blog posts with their categories (the posts' tags), and the six legal pages. Home and Catering page copy stays in the site's code for now, except the Catering pricing cards, which come from the Ops plans (a plan added or changed in Ops reaches the site on the next Publish).

**Nothing is live until Publish.** Saving only changes Ops' own tables (`site_setting`, `site_release`, `site_post`, `site_legal_page`) and marks the content "changed", which shows an *Unpublished changes* badge. The site is a static export, so a change reaches visitors only when the site is rebuilt.

**Reads (Ops to the site build).** `GET /api/site/content`, signed for its route (`X-Platterly-Timestamp`, `X-Platterly-Signature: v2=HMAC-SHA256("<timestamp>.GET.<path with query>.")` over an empty body, `X-Platterly-Event-Id`; v1 is refused since 2026-11-29, security F12), with one shared secret `SITE_SECRET`. Each picture read (`GET /api/site/media/<name>`) is signed the same way for its own path. The answer is `{ version: 1, notice, contact, releases[], posts[], pages[], plans[] }`; `plans` (added 2026-10-17) are the catering plans on the Catering page's pricing cards: the active trial plus every active plan with a monthly price (prices before GST, with GST rate and highlights). A plan with no monthly price is never sent; each plan carries an optional `featured` (added 2026-10-17: the one plan marked "Most popular", set in Ops, at most one per product, never the trial; a bundle whose plans omit the field entirely, from an older Ops, features the sole paid plan as before); with no `plans` the site uses its typed-in cards; `notice` and `contact` are `null` until first saved, and then the site uses its own file for that section. Unset `SITE_SECRET` answers 404; a bad signature 401. `apps/site/scripts/fetch-content.mjs` runs before `dev` and `build`: with `OPS_CONTENT_URL` and `SITE_SECRET` set it saves the answer to `apps/site/src/content/.ops/bundle.json` (git-ignored) and `src/lib/content.ts` reads it; with neither set it deletes that file and the site uses the files in the repo (local work, CI). A refused or failed fetch fails the build on purpose, so a deploy cannot go out with stale text.

**Scripts (2026-10-31, replaces the single analytics box of 2026-10-30).** The bundle gains `scripts`: `null` until first saved, then a list of up to 20 `{ id, name, kind, placement, enabled, code, cookies, description }`. Each is its own box under Ops, Website, Scripts. `kind` is `essential` (runs for everyone), `analytics` or `marketing` (run only after the visitor accepts that kind). `placement` is `head`, `body` (right after `<body>` opens) or `footer` (end of the page). `code` is the snippet as the tool gives it: only `<script>`, `<noscript>` and `<style>` blocks (checked on save, at most 20,000 characters, at least one `<script>` or `<style>`); `<noscript>` blocks are never run, because the site only runs code once a choice exists. `cookies` is a comma-separated list of cookie names or name starts that Decline removes; `description` is the line shown in the cookie notice and the Cookie Policy. The code never goes in the audit trail (only name, kind, place, on/off, length) and is never in the repo. The site (`apps/site/src/components/cookie-consent.tsx`) shows a cookie notice and a footer "Cookie settings" link only while an enabled analytics or marketing script exists, naming each tool; the visitor accepts or declines each kind (`platterly-consent` in the browser), declining a kind removes its scripts' cookies and reloads the page if one of them had run. The Cookie Policy page lists the same tools from the same list. A bundle without `scripts` (an older Ops) means none. It applies to platterly.in only, never the catering app or Ops. Like every website change, it goes live on Publish.

**Publish (Ops to the web server).** The button creates a `site_publish` row (`REQUESTED`) and POSTs `{ publishId }` to `SITE_DEPLOY_HOOK_URL`, signed with `SITE_SECRET` over the raw body (event id = the publish id). The hook (`scripts/site-deploy-hook.mjs`, on the VPS) answers 202 at once, pulls the code, runs the build, switches Nginx's `current` symlink and reports `POST /api/site/publish-result` `{ publishId, ok, message }` (signed the same way). Only a `REQUESTED` row can be answered, once. One publish runs at a time; a row with no answer after 30 minutes stops blocking a new one.

**Rules.** Dates are ISO days. A post's or update's address and a legal page's address cannot be changed once saved (the links people have keep working). Links must start with `/` or `https://`. Every save and every publish is in the audit log (`site.*`). First load of today's text into Ops: `npm run ops:import-site` (dry run) then `-- --apply`; it never overwrites a row already in Ops. Same-day updates are ordered by address, not by the old file order.

Setup on the server: `docs/site-publish.md`.

## 27. Notifications replace alerts (2026-10-09)

What staff are told lives in `notification` (product, business, kind, severity INFO/WARNING/CRITICAL, title, body, link, a dedupe key, read time; read is shared by all staff). A product's `alert.raised` event now creates a notification (the event's `code` becomes `kind` and title, `message` the body); the contract is unchanged. Ops itself raises: new business signed up, payment received, payment failed, trial ends in 3 days or 1 day, trial ended, a product that was readable could not be read, and the result of a website publish. A repeat with the same dedupe key adds nothing. WARNING and CRITICAL are also emailed to `STAFF_NOTIFY_EMAILS` (comma separated) when ZeptoMail is configured; mail trouble never loses the row. The old `alert` table is kept, unused, until a reviewed migration drops it; its rows were copied across (code as kind and title, message as body, acknowledged as read).

Products are added under Settings, Products (name and address; the key is made from the name). Ops reads each product's manifest by itself: a product that has never been read is tried every ten minutes, every other active product once a day (`refreshDueManifests`, in `/api/cron`). Rotating secrets and a manual check are under Advanced on the product page. The invoice prefix is edited on the product page only.


## 28. Chart blocks in reports (2026-10-09)

A report document (section 23) may now contain a `chart` block, in addition to tiles, bars, tables and text: `{ type: "chart", title, description?, kind: "line" | "area" | "bar", labels: string[], series: [{ name, values: number[], format?: "number" | "currency" }], emptyText? }`. At most 60 labels and 4 series; every series has exactly one finite number per label; labels and names are short plain text. Ops draws it (recharts) and includes it in the CSV (one row per label, one column per series). This is additive: a product that never sends a chart is unaffected, and the contract version stays 1. A product on an older Ops would have a document with a chart refused as a whole, so add charts to a product's reports only once Ops is updated.

Ops's own reports (Reports page) are now a gallery: Revenue (Subscriptions, Revenue and MRR trend, Plan mix, Failed payments), Customers (Sign-ups, Trial to paid funnel, Churn and retention, Usage and adoption, Top businesses), Compliance (GST report: invoices with CGST/SGST/IGST by month, for the accountant) and Operations (Email delivery, Staff activity). Each is built by `modules/reports/platform-reports.ts` from Ops's own records, narrowed to the product picked in the sidebar (Staff activity is about Ops itself). The picked product's own reports (its manifest's `reports`) appear in the same gallery and open at `/reports/product/<key>`; Ops's open at `/reports/<key>`. The CSV is at `/reports/export?report=<key>&scope=platform|product`.

## 29. The website editor, pictures and post publishing (2026-10-09)

The Website screens write Markdown with a visual editor (Tiptap, in `apps/ops/src/components/rich-editor.tsx`): headings, bold and italic, lists, quotes, code, links, tables, dividers and pictures. What is stored is plain Markdown, so the site's renderer and existing pages are unchanged; "Edit as Markdown" edits the raw text. Table columns may be padded with spaces when a page is first saved from the editor; it reads the same.

**Pictures** live on the Ops server's disk (`SITE_MEDIA_DIR`, default `apps/ops/.data/site-media`; one row per file in `site_media`). Upload is staff-only (`POST /api/site/media`, PNG, JPG, GIF or WebP, up to 4 MB; the file's bytes decide its type, SVG is refused). Content refers to a picture as `/uploads/<name>`; in Ops that address is served to signed-in staff (a rewrite to `GET /api/site/media/<name>`), which also answers the site build's signed request. A picture a post, page, update or share image still uses cannot be deleted. The content bundle (`GET /api/site/content`) gains `media` (the library's file names) and, on each post, `metaTitle`, `metaDescription` and `ogImage`; `apps/site/scripts/fetch-content.mjs` copies every picture the content refers to into `apps/site/public/uploads` before the build (git-ignored), and fails the build if one is missing, so the live site carries its own pictures and never calls Ops.

**Posts** have a status (Draft or Published), an optional go-live time (India time) and search fields. A draft, or a post whose time has not come, is left out of the bundle. The daily job (`/api/cron`, `publishDueScheduled`) starts a publish when a scheduled post has come due since the last successful publish, so it goes live without anyone pressing the button (only when publishing is set up). The site uses the search title and description for the page and the share picture for sharing, and falls back to the title, the summary and the site picture.

## 30. The library review (2026-10-11)

Platterly's library of dishes and ingredients (the catering product's `SystemFoodItem` and `SystemIngredient`) learns from what kitchens add, with a person deciding every change. Recipes are never part of it. Three pieces, all in `packages/contract/src/library.ts`:

**Candidates (product -> Ops, a signed GET).** `GET {product}/api/ops/library/candidates` returns `{ candidates: [...] }`, at most 500, each `{ id, kind (FOOD_ITEM | INGREDIENT | PHOTO), name, categoryName, foodType, unit, kitchenCount, suggestedMatchId, suggestedMatchName, photoUrl, updatedAt }`. Only these fields cross, and the product only lists a name once at least two different kitchens have it (`LIBRARY_MIN_KITCHENS`, default 2). **Never** a price, cost, stock, supplier, note, description or kitchen name; `parseLibraryCandidates` drops anything else and the product's own test checks the route's output. The reply is signed like any other. Ops asks at most every 30 minutes per product (`Product.libraryCheckedAt`), from its cron (`?product=<key>` scopes it), stores them in `library_candidate`, tells the staff bell once per hour, and treats a 404 as "this product has no library review". A pending candidate the product stops listing becomes WITHDRAWN. A decided candidate is never reopened.

**Decisions (Ops -> product, a signed POST).** `POST {product}/api/ops/library/decisions` with `{ candidateId, action: approve | merge | reject, entry?, mergeIntoId?, replacePhoto? }` (`parseLibraryDecision`). Approve creates a new library entry from `entry` (the reviewer may have corrected the name, category, Veg/Non-Veg, unit, description); merge adds the candidate's name as an alias of the library item `mergeIntoId` (any library item of the candidate's kind, hidden ones included, not only the suggested one; another kind answers 404); reject keeps it from being offered again. The product answers `{ result: "applied" | "already" }` (signed), or `{ error }` with 400 (missing category, type or unit), 404, 409 (the library already has that name: merge instead). Sending the same decision twice is safe. Ops records the outcome only after a correctly signed 2xx, so a refused or unsigned answer leaves the item pending with the product's reason shown. It uses the same signing secrets as commands; it is not a `Command`, so existing per-business command handling is untouched. An ingredient's `unit` is one of the 19 in `LIBRARY_UNITS` (India's 10, plus `lb`, `oz`, `gallon`, `quart`, `pint`, `cup`, `fl oz`, `tbsp`, `tsp` since worldwide step W5); release Ops before the product, so a reviewer can always see the unit that is sent.

**What the product does about it.** A nightly scan (the cron route, about once a day) groups kitchens' own items by normalized name (case, brackets, spellings and word order ignored; `src/modules/library/match.ts`), drops names the library already has under its name or an alias, ignores junk and items copied from the library, and keeps a candidate with a count. Close-but-not-exact names carry a "looks like" hint for the reviewer; the machine never merges them. Applying a decision touches only the two library tables and the candidate row: **no kitchen's own item ever changes**. The kitchen records behind a candidate stay in catering (`library_candidate_source`) so a take-down request can be traced; deleting a kitchen's data removes them. In Ops the reviewer types the library item's name (or one of its other names); Ops looks it up with the section 31 entries list in the candidate's own product and kind. **Photo candidates (`PHOTO`, 2026-10-11).** For a library dish that has only an illustration, the nightly scan also offers a picture a kitchen uploaded itself (`MenuItem.imageSource = "upload"`) for a dish with exactly that name or one of its other names (close names never count). One candidate per library dish: `id` is the product's, `name`/`categoryName`/`foodType` are the dish's, `suggestedMatchId` is the library dish, `kitchenCount` is how many kitchens have such a picture, and `photoUrl` is an absolute URL on the product's host to the newest one. It is shown to a reviewer once `LIBRARY_PHOTO_MIN_KITCHENS` (default 1) kitchens have one; unlike names, nothing new is revealed (the dish exists) and a person looks at every picture. An `approve` decision (no `entry` needed) copies the file into the library's own storage folder (`library/dishes/`), sets the dish's picture and credit ("A photo from a Platterly kitchen", no kitchen name), and flags the dish `editedInOps` so the seed keeps it; the kitchen's own file never changes. A dish that already has a real photo answers 409 unless `replacePhoto` is true; a file that is gone answers 410; `merge` answers 400; `reject` is never offered again. Kitchens that add the dish later get their own copy of the picture.

## 31. Editing the library's own entries (2026-10-11)

Ops can fix and hide what is already in a product's library (the catering `SystemFoodItem` and `SystemIngredient`), not only review new candidates. Two more signed routes on the same secrets as section 30; both parsers are in `packages/contract/src/library.ts`.

**Entries (product -> Ops, a signed GET).** `GET {product}/api/ops/library/entries?kind=FOOD_ITEM|INGREDIENT` returns `{ entries: [...] }`, each `{ id, kind, name, description, categoryName, foodType, unit, aliases, isActive }` (`parseLibraryEntries`). It is the library only: nothing a kitchen owns. Ops reads it live on each page view and keeps no copy. `kind` outside the two values answers 400.

**Update (Ops -> product, a signed POST).** `POST {product}/api/ops/library/entries` with `{ id, kind, name?, description?, categoryName?, foodType?, unit?, aliases?, isActive? }` (`parseLibraryEntryUpdate`); only the fields present change. Answers `{ result: "applied" }` (signed) or `{ error }`: 400 (ingredient category or unit not in the allowed lists), 404 (no such entry), 409 (the new name, or an alias, already belongs to another entry). The allowed units are section 30's 19. Repeating the same update is safe. Hiding is `isActive: false`: the entry leaves kitchens' pickers and can be shown again; nothing is deleted. Ops writes its audit entry only after a correctly signed 2xx.

**Suggested allergens (`kind=INGREDIENT` only, 2026-12-25).** An ingredient entry also carries `allergens`: `{ contains: [...], mayContain: [...] }` with the codes of `packages/contract/src/allergens.ts`, or `null` for no suggestion. The field is optional: Ops shows and sends it only when the entry it received has it, so an older product never loses a change without an error. An update takes the same shape; an unknown code, or allergens on a dish or a category, answers 400. An empty list is stored as `null`: the library never says that something contains nothing. A kitchen sees it only as a suggestion on an item nobody checked, and must accept and save it. **Ops ships first.**

**Categories (`kind=CATEGORY`).** The library's dish categories are entries too: `name` = `categoryName`, `aliases` are other names, no type, unit or description. An update takes `name` and `aliases`; a rename also moves every library dish in the category (they are flagged `editedInOps`) and keeps the old name as an alias; hiding answers 400. A dish's `categoryName` (on an update or an approval) must be one of the library's categories or an alias of one, and is stored under the category's own name ("Starter" becomes "Starters"); an unknown one answers 400.

**Rules the product keeps.** A rename keeps the old name as an alias (matching still recognises it, and the seed cannot re-add it). Every edited entry is flagged `editedInOps`; `npm run db:seed-catalog` then leaves it exactly as it is, and skips inserting a name that is another entry's alias. **No kitchen's own copy ever changes**; only what kitchens add from now on sees the edit. Photos are not editable here.

## 32. Kitchen categories as library categories (2026-10-11)

The library keeps its own list of dish categories (`SystemFoodCategory`, edited through section 31 with `kind=CATEGORY`). The candidate kinds of section 30 gain **`CATEGORY`**: the nightly scan collects category names that at least `LIBRARY_MIN_KITCHENS` (2) different kitchens use for their own dishes, that the list lacks by name or another name (case, plural and spelling-tolerant: "Starter" is "Starters"). A candidate carries `name`, `kitchenCount` and, when a near-identical library category exists, `suggestedMatchId` / `suggestedMatchName`; nothing else (no dish, price or kitchen name). Decisions use the same POST: `approve` adds the category (`entry.name` may be corrected; 409 when the list already has it: merge instead), `merge` adds the name as another name of the category `mergeIntoId` (404 when unknown), `reject` is never offered again. A kitchen's own categories never change. The migration seeds the list from the standard categories and every category a library dish already uses; `npm run db:seed-catalog` adds any category a catalog dish uses.

## 33. The Order QR stand (2026-10-12)

A kitchen can order 1 to 3 printed **A6 (4 x 6 in) acrylic stands** with its logo, name, a QR code to its **direct public link** and "Powered by Platterly" always at the bottom. Settings -> Platterly Link -> Order QR stand shows a live preview of the design, the price, a ship-to form (the business address by default, editable or a new address) and pays through Platterly's Razorpay. Ops holds the price, the money, the GST invoice and the printing and shipping. Owner only.

**Decisions (AJ, 2026-10-11 and 12):** a fixed template (the kitchen only chooses the quantity); price set in Ops, one price per stand before GST, shipping included, GST charged; no redirect (the QR is the link exactly as it is today, so changing the link later breaks printed stands and the Settings page warns first, with an "I understand" box); emails to the owner when the order is placed and when it ships; Ops fulfilment Placed -> Printing -> Shipped -> Delivered, forward only; Ops produces a print-ready PDF; the invoice is a downloadable GST invoice PDF in catering, from the copy frozen at payment.

**Routes** (same signed billing API as section 19, under `/api/products/{productKey}/`):

| Route | Does |
|---|---|
| `GET stand/offer` | Price of one stand with GST and whether it is on sale (a price is set and Razorpay is on) |
| `GET businesses/{id}/stand/orders` | The business's **paid** orders (unpaid and failed attempts are not shown) |
| `POST businesses/{id}/stand/orders` | `{quantity 1..3, shipTo, buyer, kitchenName, kitchenLogoUrl, linkUrl}`: creates the Razorpay order and a PENDING stand order; everything printed is frozen here |
| `POST businesses/{id}/stand/orders/verify` | Razorpay Checkout's signature, then the same confirmation the webhook does |
| `GET businesses/{id}/stand/orders/{orderId}/invoice` | The frozen invoice (seller, buyer, GST split) |

**Payment:** the Razorpay webhook (`/api/webhooks/razorpay`) tries a stand order first, then a plan payment, by Razorpay order id. Confirming (checkout verify or webhook, whichever is first) happens once: it takes the next invoice number from the product's running number (same sequence as plan invoices, so numbers never repeat), freezes the invoice, notifies staff ("New Order QR stand order") and emails the owner (`stand_placed`). Moving to Shipped emails the owner once (`stand_shipped`, with the delivery note).

**Ops screens:** Stand orders (Product group): the price and GST form, the paid orders by status, and per order: what to print, ship-to, payment and invoice number, progress with one forward button (a delivery note when shipping) and **Download print file (PDF)** (A6, the kitchen's logo converted to PNG, the QR, the link, Powered by Platterly).

**Catering:** needs the ops link (`OPS_*`), not the `OPS_BILLING` flag; with no link the section says it cannot be ordered right now. Test keys in Ops until the billing cutover (`docs/ops-cutover.md`). Package: `packages/contract/src/stand.ts`.

**Not built:** reordering from an old order in one click, a stand price per quantity (volume discount), tracking links, the invoice shown inside Ops, and a default HSN code (staff can set the stand's HSN / SAC code in Ops, Stand orders; until they do, the invoice prints the SAC code from Billing).



## Public lead endpoint and monitoring (2026-10-12)

Ops exposes `POST /api/public/enquiries` (no signature; CORS limited to `SITE_ORIGINS`, honeypot field `website`, 10 requests per hour per address) for the marketing site's Book a demo form. It is not part of the signed product contract. Both apps report errors to Sentry when `SENTRY_DSN` is set. Deployment, backups and blue/green slots are in `deploy/README.md`.
