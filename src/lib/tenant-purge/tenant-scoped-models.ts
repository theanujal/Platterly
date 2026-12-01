/**
 * Chunk 5 Group 5.4 — explicit, hand-maintained list of Prisma delegate names
 * purged by "Delete All Data" (Settings → Danger Zone).
 *
 * Prisma 7.10.0's `prisma-client` generator (per-model-file, ESM) exposes no
 * runtime model-introspection API — no `Prisma.dmmf`, no `Prisma.ModelName`
 * (verified against `src/generated/prisma/`; the only runtime data model
 * lives in an internal generated file explicitly marked "under no
 * circumstances should you import this file directly"). So this array is
 * the actual source of truth for what gets deleted, not a convenience
 * cache of something reflectable — `__tests__/tenant-scoped-models.test.ts`
 * parses `prisma/schema.prisma` directly and fails the build the moment a
 * new `organizationId`-bearing model is added without being classified
 * here or in `PURGE_EXEMPT_MODELS` below. That guardrail test is what makes
 * this "schema-driven" in practice.
 */
export const TENANT_SCOPED_DELEGATES = [
  "invitation",
  "branch",
  "kitchen",
  "store",
  "storefrontVisit",
  "notification", // notificationLog cascades automatically (DB-level onDelete: Cascade via notificationId)
  "whatsAppMessage",
  "secureAccessToken",
  "tenantSetting",
  // Chunk 6 (reworked 2026-09-14) — menuMenuItem/menuItemCategory/
  // menuCategoryAssignment/eventTypeMenu have no organizationId of their
  // own; they cascade automatically (DB-level onDelete: Cascade) when their
  // parent menu/menuItem/menuCategory/eventType row here is deleted.
  "menuCategory",
  "recipe", // recipeIngredient cascades off it; must precede "menuItem"/"inventory" (Restrict to inventory)
  "libraryCandidateSource", // 2026-10-11: which kitchen records back a library candidate; a purged kitchen leaves no trace
  "menuItem",
  "menu",
  // Chunk 11 (2026-09-17) — menuSelection has its own organizationId (used
  // directly by Kitchen Dashboard/admin queries, unlike its child
  // menuSelectionItem/menuVersion/menuVersionItem, which cascade off it
  // automatically and have no organizationId of their own). Its own FK to
  // Event is onDelete: Cascade, so this deleteMany is redundant with
  // "event" below at the DB level either way — listed here purely to
  // satisfy the guardrail test, order doesn't matter against "event".
  "menuSelection",
  // 2026-09-30 — menuApprovalNote keeps its own organizationId but also cascades off menuSelection; listed for the guardrail (order does not matter).
  "menuApprovalNote",
  // 2026-09-30 — statusChange keeps its own organizationId and cascades off order; listed for the guardrail.
  "statusChange",
  // Chunk 9 — Event has onDelete: Restrict FKs to Customer/EventType, and
  // its child eventRequiredInventory (no organizationId of its own,
  // cascades off Event automatically) has onDelete: Restrict to Inventory.
  // purge.ts runs this array in order inside one transaction, so "event"
  // MUST precede "eventType"/"inventory"/"customer" below or their
  // deleteMany calls fail on the still-referencing Event rows.
  "event",
  "eventType",
  "addOn",
  // Chunk 7 — inventoryTransaction has no organizationId of its own; it
  // cascades automatically (DB-level onDelete: Cascade) off its parent
  // inventory row.
  // Chunk 18.3 — purchase orders and supplier payments are Restrict to supplier/inventory; purchaseOrderItem cascades off its order.
  "eventStaffCount", // cascades off its event; listed for the guardrail
  "eventTask", // cascades off its event; listed for the guardrail
  "eventLogistics",
  "staffAssignment", // cascades off its event and staff member; listed for the guardrail
  "staffMember",
  "purchaseOrder",
  "supplierPayment",
  "supplierItem", // cascades off supplier and inventory; listed for the guardrail (order does not matter)
  "goodsReceipt", // cascades off purchaseOrder (its lines too); listed for the guardrail
  "stockBatch", // cascades off inventory (its allocations too); listed for the guardrail
  "inventory",
  "supplier", // inventory / expense / recurringExpense point at it with SetNull, so order does not matter
  // Chunk 10 — orderItem/mealPlanEntry have no organizationId of their own;
  // they cascade automatically off their parent order row. Order.customerId
  // is onDelete: Restrict (same reasoning as Event's), so "order" must
  // precede "customer" below. Order->Event is the reverse direction
  // (Event.orderId, onDelete: SetNull) — no ordering constraint either way.
  // Chunk 14 — payment, invoice (invoiceItem cascades off it) and paymentLink carry
  // onDelete: Restrict to order, so all three MUST precede "order". The kitchen's saved
  // Razorpay / UPI settings are tenantSetting rows, purged above with the rest.
  "expense", // cascades off order too; listed for the guardrail (order does not matter)
  "expenseAttachment", // cascades off its expense; listed for the guardrail
  "recurringExpense", // an Expense's recurringExpenseId is SetNull, so order does not matter
  "payment",
  "invoice",
  "paymentLink",
  "order",
  // Chunk 10 Group 10.1 — quotationItem has no organizationId of its own,
  // cascades off its parent quotation row. Quotation.customerId is also
  // onDelete: Restrict, so "quotation" must precede "customer" too.
  // Order.quotationId is the reverse direction (SetNull) — no constraint
  // between "order" and "quotation" either way.
  "quotation",
  // Chunk 12 — storefrontDraft.customerId cascades (not Restrict), so
  // order relative to "customer" doesn't matter; listed explicitly because it
  // carries its own organizationId.
  "storefrontDraft",
  // customerNote carries its own organizationId and cascades off customer; listed for the guardrail (order does not matter).
  "customerNote",
  "customer",
] as const;

/**
 * `organizationId`-bearing models deliberately NEVER purged by Delete All
 * Data, and why:
 * - Member: purging your own membership row would lock the acting owner
 *   (and everyone else) out of the org they just purged — the Organization
 *   row survives the purge, so it must stay reachable. Worse: an owner with
 *   no Member row left would self-heal into a brand-new, different
 *   Organization on their very next request (see `auto-provision.ts`),
 *   permanently orphaning the one they just purged.
 * - Subscription: purging leaves the tenant with zero plan rows, which
 *   plan-limit checks elsewhere aren't designed to handle, and destroys
 *   billing history the product doc says must never be deleted.
 * - AuditLog: the audit trail — including the entry this very purge routine
 *   writes describing itself — is permanent regardless of data purges,
 *   matching existing precedent (`tenant.ts`'s `deactivateTenant` comment).
 * - OpsSnapshot: the plan and lock state Platterly Ops issued for the kitchen. It is the kitchen's standing with
 *   Platterly, not its data: purging it would drop an unpaid kitchen's lock (or its paid limits) until ops pushed again.
 * - OpsNotice: the sidebar notice Platterly Ops set for the kitchen. It is Platterly's message to the kitchen, not the
 *   kitchen's data; purging it would hide the notice until ops sent it again.
 * - OrganizationBillingProfile: the read copy of the billing profile Ops keeps. It is billing history, not a business record the purge removes; `eraseTenant` takes it
 *   with the Organization (it cascades).
 * - RolePermissionOverride: who may do what in the kitchen. It goes with the team (Member is exempt for the same reason), not
 *   with the business records the purge removes; wiping it would silently widen or narrow every teammate's access.
 * - MobilePushToken: the teammates' phones registered for app pushes (Caterly app). It goes with the team and their sessions, not
 *   with the business records; purging it would silently stop every phone's pushes. Sign-out and the Organization cascade remove it.
 */
export const PURGE_EXEMPT_MODELS = ["Member", "Subscription", "SubscriptionPayment", "AuditLog", "OpsSnapshot", "OpsNotice", "RolePermissionOverride", "OrganizationBillingProfile", "MobilePushToken"] as const;
