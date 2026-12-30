import { createPaymentLink, sendPaymentLink } from "@/modules/payments/payment-links";
import { getPaymentSettingsView } from "@/modules/payments/payment-settings";
import { countryOfKitchen } from "@/modules/payments/tax-settings";
import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { audit } from "@/lib/audit/audit";
import { emailPayload, loadOrderContext, notifyCustomer, onCustomerMenuAction, onMenuSentForApproval } from "@/modules/notifications/triggers";
import { issueToken, resolveToken } from "@/lib/secure-access/token";
import { canonicalUrl } from "@/lib/seo/canonical";
import { createEventForOrder, lockOrderRow } from "@/modules/orders/order";
import { menuGuestCount, priceMeals } from "@/modules/orders/meal-pricing";
import { parseCustomCharges, resolveCustomCharges } from "@/modules/orders/custom-charges";
import { orderTaxOf } from "@/modules/orders/order-tax";
import { runWhileOrderOpen } from "@/modules/orders/kitchen-lock";
import { OrderLockedError } from "@/modules/orders/order-lock";
import { OrderCompletedError } from "@/modules/orders/order-guard";
import { cleanEventVenues, cleanVenue, VenueDetailsError, writeEventVenues, type PerEventVenue, type VenueDetailsInput } from "@/modules/orders/event-venues";
import {
  addMenuApprovalNote,
  addNoteToOpenOrder,
  OrderClosedError,
  mirrorSelectionItemsFromMealPlan,
  createMenuSelection,
  lockMenuSelection,
  customerApproves,
  customerRequestsChanges,
  runHandoffTransaction,
  transitionInTransaction,
  InvalidMenuSelectionTransitionError,
} from "./menu-approval";
import type { ApprovalSnapshot } from "./approval-snapshot";
import { allergenChanges, snapshotChanges } from "./snapshot-diff";
import { customerAllergens } from "@/modules/allergens/dish-allergens";
import { allergensOn } from "@/modules/allergens/settings";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import type { MenuSelectionStatus, VenueType } from "@/generated/prisma/enums";

/**
 * Team -> customer approval (AJ, 2026-09-26). The team sends the menu; each
 * send freezes a MenuVersion (snapshot) and issues a version-specific,
 * expiring, no-login link. Only the LATEST version's link can approve, and
 * only while the menu is still awaiting the customer — an old email can never
 * approve an outdated menu.
 */

/** Shown when a Custom Menu is sent before its per-plate price has been quoted. */
export const CUSTOM_QUOTE_MISSING_MESSAGE =
  "This custom menu has no price yet. Enter the price per plate under \"Quote the price per plate\" before sending it to the customer. If you can't change order prices, ask someone who can to enter it.";

/** How long an approval link stays valid. */
export const APPROVAL_LINK_DAYS = 14;

/** Statuses from which the team may send (or re-send) a menu to the customer. */
const SENDABLE_STATUSES: MenuSelectionStatus[] = ["DRAFT", "CHANGES_REQUESTED"];
/** The only statuses in which the customer's link may still act. */
const AWAITING_CUSTOMER: MenuSelectionStatus[] = ["SENT_TO_CUSTOMER", "CUSTOMER_REVIEWING"];
/** Once approved the same link carries the Venue & Delivery step and then the read-only Confirmation. */
const APPROVED: MenuSelectionStatus[] = ["CUSTOMER_APPROVED", "FINAL_LOCKED"];
const LINK_LIVE_STATUSES: MenuSelectionStatus[] = [...AWAITING_CUSTOMER, ...APPROVED];
/** After approval the link has to outlive the original 14 days: the venue form can come days later. */
const APPROVED_LINK_MIN_DAYS = 30;

async function buildSnapshot(organizationId: string, orderId: string, menuSelectionId: string): Promise<ApprovalSnapshot> {
  const [order, selection] = await Promise.all([
    prisma.order.findFirstOrThrow({
      where: { id: orderId, organizationId },
      include: {
        customer: { select: { name: true } },
        eventType: { select: { name: true } },
        mealPlanEntries: {
          include: { menu: { select: { name: true, description: true, image: true, pricePerPlate: true } }, items: { orderBy: { createdAt: "asc" } } },
          orderBy: [{ date: "asc" }, { mealType: "asc" }],
        },
        items: { where: { mealPlanEntryId: null }, orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.menuSelection.findFirstOrThrow({ where: { id: menuSelectionId, organizationId }, include: { items: { orderBy: { createdAt: "asc" } } } }),
  ]);

  const mealItemNames = new Set(order.mealPlanEntries.flatMap((entry) => entry.items.map((item) => item.name)));

  // The category each dish sits in and each add-on's type, so the approval page can group them (2026-10-02).
  const allItems = order.mealPlanEntries.flatMap((entry) => entry.items);
  const dishIds = [...new Set(allItems.map((item) => item.menuItemId).filter((id): id is string => !!id))];
  const addOnIds = [...new Set(allItems.map((item) => item.addOnId).filter((id): id is string => !!id))];
  const [shown, dishCategories, addOns] = await Promise.all([
    customerAllergens(organizationId, [...allItems, ...selection.items, ...order.items]),
    dishIds.length > 0
      ? prisma.menuItemCategory.findMany({ where: { menuItemId: { in: dishIds } }, select: { menuItemId: true, category: { select: { name: true } } }, orderBy: { createdAt: "asc" } })
      : [],
    addOnIds.length > 0 ? prisma.addOn.findMany({ where: { id: { in: addOnIds }, organizationId }, select: { id: true, type: true, priceType: true, includedInPackage: true } }) : [],
  ]);
  const categoryOfDish = new Map<string, string>();
  for (const row of dishCategories) if (!categoryOfDish.has(row.menuItemId)) categoryOfDish.set(row.menuItemId, row.category.name);
  const addOnById = new Map(addOns.map((addOn) => [addOn.id, addOn]));

  // The pieces of the total, from the very same pricing rule the order uses.
  const pricing = priceMeals(
    order.mealPlanEntries.map((entry) => ({
      price: entry.price === null ? null : Number(entry.price),
      menuPricePerPlate: entry.menu ? Number(entry.menu.pricePerPlate) : null,
      items: entry.items.map((item) => ({ itemType: item.itemType, unitPrice: Number(item.unitPrice), quantity: item.quantity, isExtra: item.isExtra })),
    })),
    order.individualPricingEnabled,
    menuGuestCount(order),
  );
  let extrasAmount = 0;
  let liveCountersAmount = 0;
  let addOnsAmount = 0;
  for (const item of allItems) {
    const amount = Number(item.unitPrice) * item.quantity;
    if (item.itemType === "ADD_ON") {
      if (item.addOnId && addOnById.get(item.addOnId)?.type === "LIVE_COUNTER") liveCountersAmount += amount;
      else addOnsAmount += amount;
    } else if (item.isExtra) extrasAmount += amount;
  }
  const childrenCharge = Number(order.childrenCharge);
  const total = Number(order.total);
  const tax = orderTaxOf(order);
  const taxTotal = tax.reduce((sum, line) => sum + line.amount, 0);
  const customCharges = resolveCustomCharges(parseCustomCharges(order.customCharges), Number(order.subtotal)).map((c) => ({ label: c.label, amount: c.amount }));

  return {
    customerName: order.customer.name,
    eventTypeName: order.eventType?.name ?? null,
    eventStartDate: order.eventStartDate.toISOString().slice(0, 10),
    eventEndDate: order.eventEndDate.toISOString().slice(0, 10),
    venue: order.venue ?? order.eventAddress ?? null,
    guests: order.totalParticipants,
    total,
    meals: order.mealPlanEntries.map((entry) => ({
      date: entry.date.toISOString().slice(0, 10),
      mealType: entry.mealType,
      menuName: entry.menu?.name ?? null,
      menuId: entry.menuId,
      price: entry.price === null ? null : Number(entry.price),
      menuImage: entry.menu?.image ?? null,
      menuDescription: entry.menu?.description ?? null,
      pricePerPlate: entry.menu ? Number(entry.menu.pricePerPlate) : null,
      items: entry.items.map((item) => {
        const addOn = item.addOnId ? addOnById.get(item.addOnId) : undefined;
        return {
          name: item.name,
          quantity: item.quantity,
          itemType: item.itemType,
          catalogId: item.menuItemId ?? item.addOnId ?? item.menuId ?? undefined,
          unitPrice: Number(item.unitPrice),
          isExtra: item.isExtra,
          category: item.menuItemId ? (categoryOfDish.get(item.menuItemId) ?? null) : null,
          ...(addOn ? { addOnType: addOn.type, priceType: addOn.priceType, included: addOn.includedInPackage } : {}),
          ...shown(item),
        };
      }),
    })),
    // The meal plan is the source of truth now; a dish already listed under a meal isn't repeated here.
    selectedItems: [
      ...selection.items.filter((item) => !mealItemNames.has(item.name)).map((item) => ({ name: item.name, isExtra: item.isExtra, ...shown(item) })),
      ...order.items.map((item) => ({ name: item.name, isExtra: false, ...shown(item) })),
    ],
    isCustomMenu: selection.isCustomMenu,
    breakdown: {
      menuAmount: pricing.menuAmount,
      extrasAmount,
      liveCountersAmount,
      addOnsAmount,
      childrenCharge,
      adjustments: total - taxTotal - (pricing.menuAmount + extrasAmount + liveCountersAmount + addOnsAmount + childrenCharge),
      transportation: Number(order.transportationCost),
      otherCharges: Number(order.otherCharges),
      customCharges,
      discount: Number(order.discount),
      ...(tax.length > 0 ? { tax } : {}),
    },
    childBelow5Count: order.childBelow5Count ?? 0,
    child5To10Count: order.child5To10Count ?? 0,
    adultCount: order.adultCount ?? 0,
  };
}

async function revokeVersionTokens(organizationId: string, versionIds: string[], db: Prisma.TransactionClient | typeof prisma = prisma) {
  if (versionIds.length === 0) return;
  await db.secureAccessToken.updateMany({
    where: { organizationId, resourceType: "MENU_APPROVAL", resourceId: { in: versionIds }, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** The order's menu selection, creating its Event and MenuSelection first for an Order that has none (an admin-created Order). */
async function ensureMenuSelection(organizationId: string, orderId: string, actorUserId?: string) {
  // The check and the creates are one transaction under the order's row lock. Two first sends (or two saves) at once: the second waits,
  // then finds the first one's selection and uses it, so there is one Event and one MenuSelection, never two, and a failure part way
  // (no Event Type, a plan limit) rolls back the Event too, leaving nothing behind.
  return prisma.$transaction(
    async (tx) => {
      await lockOrderRow(tx, organizationId, orderId);
      const existing = await tx.menuSelection.findFirst({ where: { organizationId, event: { orderId } }, orderBy: { createdAt: "asc" } });
      if (existing) return existing;

      // createEventForOrder refuses an Order without an Event Type, with a message the caller can show as-is.
      const event =
        (await tx.event.findFirst({ where: { organizationId, orderId }, orderBy: { createdAt: "asc" } })) ??
        (await createEventForOrder(organizationId, orderId, actorUserId, undefined, tx));
      return createMenuSelection(organizationId, event.id, undefined, tx);
    },
    { timeout: 20_000 },
  );
}

/**
 * Every order with an Event Type gets its Event and a Draft MenuSelection as soon as it is saved, so it always shows up in
 * Menu Approvals (AJ, 2026-09-30), and the flat selection rows mirror its meal plan. Null for an order with no Event Type yet.
 */
export async function ensureOrderMenuSelection(organizationId: string, orderId: string, actorUserId?: string) {
  const order = await prisma.order.findFirstOrThrow({ where: { id: orderId, organizationId }, select: { eventTypeId: true } });
  if (!order.eventTypeId) return null;
  const selection = await ensureMenuSelection(organizationId, orderId, actorUserId);
  if (["DRAFT", "CHANGES_REQUESTED"].includes(selection.status)) {
    await mirrorSelectionItemsFromMealPlan(organizationId, selection.id);
  }
  return selection;
}

/**
 * "Send Menu for Approval" / "Send Updated Menu for Approval". Freezes the
 * order's current menu as the next version (v1, v2, …), supersedes and kills
 * the links of every earlier version, moves the order to Awaiting Customer
 * Approval and issues + logs the customer's approval link. `notify()` is log-
 * only until a provider is wired (Chunk 16), so callers should also show the
 * returned `url` to staff.
 */
export async function sendMenuForApproval(
  organizationId: string,
  target: { orderId: string } | { menuSelectionId: string },
  actorUserId: string,
  note?: string,
  /** `replaceLive`: the menu is already with the customer; send the current order as the next version and kill the old link (the team's "Resend updated menu"). */
  options: { replaceLive?: boolean } = {},
) {
  let selectionId: string;
  let orderId: string;
  if ("menuSelectionId" in target) {
    const found = await prisma.menuSelection.findFirstOrThrow({ where: { id: target.menuSelectionId, organizationId }, include: { event: { select: { orderId: true } } } });
    if (!found.event.orderId) throw new InvalidMenuSelectionTransitionError("This menu isn't attached to an order.", { key: "menuApprovalReview.errors.notAttached" });
    selectionId = found.id;
    orderId = found.event.orderId;
  } else {
    orderId = target.orderId;
    selectionId = (await ensureMenuSelection(organizationId, orderId, actorUserId)).id;
  }

  // Everything that makes a send (the version, its items, replacing the older versions and their links, the status change and the
  // new link) is one transaction under the menu's row lock. Two sends at once run one after the other: the second finds the menu
  // already with the customer and is refused, and a refused send leaves no version, no revoked link and no status change behind.
  const sent = await runHandoffTransaction(organizationId, { recordId: orderId, actorUserId }, async (tx, afterCommit) => {
    await lockMenuSelection(tx, organizationId, selectionId);
    const menuSelection = await tx.menuSelection.findFirstOrThrow({ where: { id: selectionId, organizationId } });
    const replacingLive = options.replaceLive === true && AWAITING_CUSTOMER.includes(menuSelection.status);
    if (!replacingLive && !SENDABLE_STATUSES.includes(menuSelection.status)) {
      throw AWAITING_CUSTOMER.includes(menuSelection.status)
        ? new InvalidMenuSelectionTransitionError("This menu is already with the customer. Recall it first if you need to change it.", { key: "menuApprovalReview.errors.withCustomer" })
        : new InvalidMenuSelectionTransitionError("This menu has already been approved by the customer.", { key: "menuApprovalReview.errors.alreadyApproved" });
    }
    // A Custom Menu has no price until the kitchen quotes one (Decision 13): sending it now would show the customer a menu with no price,
    // or let the order's amount stand at zero. Nothing is filled in for them; the quote needs the permission to change order prices.
    if (menuSelection.isCustomMenu && menuSelection.customPricePerPlate === null) {
      throw new InvalidMenuSelectionTransitionError(CUSTOM_QUOTE_MISSING_MESSAGE, { key: "menuApprovalReview.errors.customQuoteMissing" });
    }

    const previous = await tx.menuVersion.findMany({ where: { menuSelectionId: menuSelection.id }, select: { id: true, versionNumber: true } });
    const versionNumber = previous.reduce((max, v) => Math.max(max, v.versionNumber), 0) + 1;
    const snapshot = await buildSnapshot(organizationId, orderId, menuSelection.id);
    const items = await tx.menuSelectionItem.findMany({ where: { menuSelectionId: menuSelection.id } });

    const now = new Date();
    const version = await tx.menuVersion.create({
      data: {
        menuSelectionId: menuSelection.id,
        versionNumber,
        status: "SENT_TO_CUSTOMER",
        sentAt: now,
        snapshot: JSON.parse(JSON.stringify(snapshot)),
      },
    });
    if (items.length > 0) {
      await tx.menuVersionItem.createMany({
        data: items.map((item) => ({
          menuVersionId: version.id,
          itemType: item.itemType,
          menuId: item.menuId,
          menuItemId: item.menuItemId,
          addOnId: item.addOnId,
          name: item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
        })),
      });
    }
    await tx.menuVersion.updateMany({ where: { menuSelectionId: menuSelection.id, id: { not: version.id }, supersededAt: null }, data: { supersededAt: now } });
    await revokeVersionTokens(organizationId, previous.map((v) => v.id), tx);

    await tx.menuSelection.update({ where: { id: menuSelection.id }, data: { currentVersion: versionNumber } });
    const isResend = versionNumber > 1;
    // Replacing a live link leaves a menu that is already Customer Reviewing where it is; one still "Sent" moves to Reviewing like any resend.
    if (!(replacingLive && menuSelection.status === "CUSTOMER_REVIEWING")) {
      await transitionInTransaction(tx, afterCommit, organizationId, menuSelection.id, isResend ? "CUSTOMER_REVIEWING" : "SENT_TO_CUSTOMER", "menu_selection.sent_to_customer", {
        actorUserId,
        trigger: isResend ? "Updated menu sent to customer" : "Menu sent to customer",
      });
    }

    if (note?.trim()) {
      const author = await tx.user.findUnique({ where: { id: actorUserId }, select: { name: true } });
      await addMenuApprovalNote(organizationId, menuSelection.id, { authorType: "TEAM", authorName: author?.name ?? null, body: note, versionNumber }, tx);
    }

    const token = await issueToken({ organizationId, resourceType: "MENU_APPROVAL", resourceId: version.id, expiresInDays: APPROVAL_LINK_DAYS }, tx);
    await audit(
      {
        organizationId,
        actorUserId,
        action: "menu_selection.version_sent",
        recordType: "MenuSelection",
        recordId: menuSelection.id,
        after: { versionNumber, versionId: version.id },
      },
      tx,
    );
    return { menuSelectionId: menuSelection.id, versionId: version.id, versionNumber, url: canonicalUrl(`/menu-approval/${token.token}`) };
  });

  // Only once the send has committed: tell the customer and the team (a refused or rolled-back send tells nobody).
  const context = await loadOrderContext(organizationId, orderId);
  await notifyCustomer({
    organizationId,
    event: "menu_approval.sent",
    email: context.customerEmail,
    payload: emailPayload(context, { menuSelectionId: sent.menuSelectionId, versionNumber: sent.versionNumber, url: sent.url }),
  });
  await onMenuSentForApproval(organizationId, orderId, sent.versionNumber);
  return sent;
}

export interface ApprovalFreshness {
  stale: boolean;
  /** In words, what the customer's page no longer matches. */
  reasons: string[];
  /** The total the customer is looking at, and what the order says now. */
  sentTotal: number;
  currentTotal: number;
}

/**
 * Whether the page the customer is looking at still matches the order (AJ, 2026-10-16). The customer's page is a frozen copy taken when
 * the menu was sent, so a later change to the adults, the children, the price, the meals or their dishes only reaches it when the team
 * sends the menu again. Null unless the menu is with the customer (SENT_TO_CUSTOMER / CUSTOMER_REVIEWING) and its version has a snapshot.
 */
export async function getApprovalFreshness(organizationId: string, menuSelectionId: string): Promise<ApprovalFreshness | null> {
  const selection = await prisma.menuSelection.findFirst({ where: { id: menuSelectionId, organizationId }, select: { status: true, currentVersion: true, event: { select: { orderId: true } } } });
  if (!selection || !AWAITING_CUSTOMER.includes(selection.status) || !selection.event.orderId) return null;
  const version = await prisma.menuVersion.findUnique({ where: { menuSelectionId_versionNumber: { menuSelectionId, versionNumber: selection.currentVersion } }, select: { snapshot: true } });
  const sent = version?.snapshot as ApprovalSnapshot | null | undefined;
  if (!sent) return null;
  const live = await buildSnapshot(organizationId, selection.event.orderId, menuSelectionId);
  const reasons = snapshotChanges(sent, live, await getKitchenMoney(organizationId));
  return { stale: reasons.length > 0, reasons, sentTotal: sent.total, currentTotal: live.total };
}

/**
 * The dishes whose allergens or labels are no longer what the customer approved (worldwide W6b), by name. The approval page keeps the frozen
 * list and nothing is sent by itself: the kitchen reads this on the order and decides. Empty before the approval and once the order is closed.
 */
export async function allergensChangedSinceApproval(organizationId: string, orderId: string): Promise<string[]> {
  if (!(await allergensOn(organizationId))) return [];
  const selection = await prisma.menuSelection.findFirst({
    where: { organizationId, status: { in: APPROVED }, event: { orderId, order: { status: { notIn: ["COMPLETED", "CANCELLED"] } } } },
    select: { id: true, currentVersion: true, versions: { select: { versionNumber: true, snapshot: true } } },
  });
  const approved = selection?.versions.find((v) => v.versionNumber === selection.currentVersion)?.snapshot as ApprovalSnapshot | null | undefined;
  return selection && approved ? allergenChanges(approved, await buildSnapshot(organizationId, orderId, selection.id)) : [];
}

/**
 * The live link for the menu's current version, or null when none is active — for staff to copy. It stays live after
 * the customer approves (it then carries the Venue & Delivery form and the Confirmation), until the order is done.
 */
export async function getActiveApprovalUrl(organizationId: string, menuSelectionId: string): Promise<string | null> {
  const selection = await prisma.menuSelection.findFirst({ where: { id: menuSelectionId, organizationId }, select: { status: true, currentVersion: true } });
  if (!selection || !LINK_LIVE_STATUSES.includes(selection.status)) return null;
  const version = await prisma.menuVersion.findUnique({ where: { menuSelectionId_versionNumber: { menuSelectionId, versionNumber: selection.currentVersion } }, select: { id: true } });
  if (!version) return null;
  const token = await prisma.secureAccessToken.findFirst({
    where: {
      organizationId,
      resourceType: "MENU_APPROVAL",
      resourceId: version.id,
      revokedAt: null,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    orderBy: { createdAt: "desc" },
  });
  return token ? canonicalUrl(`/menu-approval/${token.token}`) : null;
}

/** Pulls a sent menu back for editing and kills its link — the customer's email stops working immediately. */
export async function recallMenuFromCustomer(organizationId: string, menuSelectionId: string, actorUserId: string) {
  const selection = await prisma.menuSelection.findFirstOrThrow({ where: { id: menuSelectionId, organizationId }, include: { event: { select: { orderId: true } } } });
  // The status change, the replaced versions and the dead links are one transaction: a recall that loses a race (the customer approved
  // first, or someone else already recalled it) is refused and leaves every version and link exactly as it was.
  return runHandoffTransaction(organizationId, { recordId: selection.event.orderId ?? selection.id, actorUserId }, async (tx, afterCommit) => {
    const result = await transitionInTransaction(tx, afterCommit, organizationId, menuSelectionId, "DRAFT", "menu_selection.recalled", { actorUserId, trigger: "Menu recalled for editing" });
    const versions = await tx.menuVersion.findMany({ where: { menuSelectionId: selection.id, supersededAt: null }, select: { id: true } });
    await tx.menuVersion.updateMany({ where: { id: { in: versions.map((v) => v.id) } }, data: { supersededAt: new Date() } });
    await revokeVersionTokens(organizationId, versions.map((v) => v.id), tx);
    return result;
  });
}

/**
 * Kills the live customer link(s) for a menu (the approved or recalled version's link must stop working). `supersede`
 * also marks the outstanding versions as replaced, as a recall does; without it the last approved version stays current.
 */
export async function revokeOutstandingApprovalLinks(organizationId: string, menuSelectionId: string, options?: { supersede?: boolean }, db: Prisma.TransactionClient | typeof prisma = prisma) {
  const versions = await db.menuVersion.findMany({ where: { menuSelectionId, supersededAt: null }, select: { id: true } });
  if (options?.supersede) {
    await db.menuVersion.updateMany({ where: { id: { in: versions.map((v) => v.id) } }, data: { supersededAt: new Date() } });
  }
  await revokeVersionTokens(organizationId, versions.map((v) => v.id), db);
}

/** Which screen the link shows: the menu to approve, the venue form once approved, or the read-only confirmation. */
export type ApprovalLinkStage = "REVIEW" | "VENUE" | "CONFIRMATION";

export type ResolvedApprovalLink =
  | { ok: false }
  | {
      ok: true;
      stage: ApprovalLinkStage;
      organizationId: string;
      organizationName: string;
      organizationLogo: string | null;
      /** How the customer reaches the kitchen (call, WhatsApp, email) on the confirmation page. */
      organizationContact: { phone: string | null; email: string | null };
      menuSelectionId: string;
      orderId: string | null;
      versionId: string;
      versionNumber: number;
      snapshot: ApprovalSnapshot;
      /** What the customer sent on the venue form (Confirmation), or what is already on the order to pre-fill it (Venue). */
      venue: VenueDetails;
      /** True when the venue differs by event: `eventVenues` then holds one entry per meal slot, keyed "date-MEALTYPE" like ApprovalMealView.key (the `venue` above is the first event's). */
      venuePerEvent: boolean;
      eventVenues: { key: string; venue: VenueDetails }[];
      venueDetailsSubmittedAt: Date | null;
    };

export interface VenueDetails {
  venueType: VenueType | null;
  venueBuildingName: string;
  venueDoorNumber: string;
  venueTower: string;
  venueFloor: string;
  completeVenueAddress: string;
  venueLandmark: string;
  venueContactName: string;
  venueContactPhone: string;
  venueAccessInstructions: string;
  cookingInstructions: string;
  gasElectricAvailable: boolean;
  liveCounterAvailable: boolean;
}

/**
 * Every check the public page and the customer actions run, in one place:
 * the token is real, unrevoked, unexpired and for a menu approval; its version
 * exists and is the CURRENT, unsuperseded one; and the menu is either awaiting
 * the customer (REVIEW), approved with no venue details yet (VENUE) or approved
 * with them in (CONFIRMATION, read-only). A Completed or Cancelled order ends the
 * link. Any failure returns the same `{ ok: false }` — the caller can't tell a
 * wrong token from an old one from one already finished (no probing).
 */
export async function resolveApprovalLink(token: string): Promise<ResolvedApprovalLink> {
  const resolved = await resolveToken(token);
  if (!resolved || resolved.resourceType !== "MENU_APPROVAL") return { ok: false };

  const version = await prisma.menuVersion.findUnique({
    where: { id: resolved.resourceId },
    include: {
      menuSelection: {
        select: {
          id: true,
          organizationId: true,
          status: true,
          currentVersion: true,
          organization: { select: { name: true, logo: true, contactPhone: true, contactEmail: true } },
          event: { select: { orderId: true } },
        },
      },
    },
  });
  if (!version || !version.snapshot) return { ok: false };

  const selection = version.menuSelection;
  if (selection.organizationId !== resolved.organizationId) return { ok: false };
  if (version.supersededAt || version.versionNumber !== selection.currentVersion) return { ok: false };
  if (!LINK_LIVE_STATUSES.includes(selection.status)) return { ok: false };

  const orderId = selection.event.orderId;
  const order = orderId
    ? await prisma.order.findFirst({
        where: { id: orderId, organizationId: selection.organizationId },
        select: {
          status: true,
          venue: true,
          venueType: true,
          venueDoorNumber: true,
          venueTower: true,
          venueFloor: true,
          eventAddress: true,
          venueLandmark: true,
          venueContactName: true,
          venueContactPhone: true,
          venueAccessInstructions: true,
          cookingInstructions: true,
          gasElectricAvailable: true,
          liveCounterAvailable: true,
          venueDetailsSubmittedAt: true,
          venuePerEvent: true,
          eventVenues: { orderBy: { date: "asc" } },
        },
      })
    : null;
  // A finished or cancelled order ends the customer's link for good.
  if (order && (order.status === "COMPLETED" || order.status === "CANCELLED")) return { ok: false };

  const submittedAt = order?.venueDetailsSubmittedAt ?? null;
  const stage: ApprovalLinkStage = AWAITING_CUSTOMER.includes(selection.status) ? "REVIEW" : submittedAt ? "CONFIRMATION" : "VENUE";

  return {
    ok: true,
    stage,
    organizationId: selection.organizationId,
    organizationName: selection.organization.name,
    organizationLogo: selection.organization.logo,
    organizationContact: { phone: selection.organization.contactPhone, email: selection.organization.contactEmail },
    menuSelectionId: selection.id,
    orderId,
    versionId: version.id,
    versionNumber: version.versionNumber,
    snapshot: version.snapshot as unknown as ApprovalSnapshot,
    venue: {
      venueType: order?.venueType ?? null,
      venueBuildingName: order?.venue ?? "",
      venueDoorNumber: order?.venueDoorNumber ?? "",
      venueTower: order?.venueTower ?? "",
      venueFloor: order?.venueFloor ?? "",
      completeVenueAddress: order?.eventAddress ?? "",
      venueLandmark: order?.venueLandmark ?? "",
      venueContactName: order?.venueContactName ?? "",
      venueContactPhone: order?.venueContactPhone ?? "",
      venueAccessInstructions: order?.venueAccessInstructions ?? "",
      cookingInstructions: order?.cookingInstructions ?? "",
      gasElectricAvailable: order?.gasElectricAvailable ?? false,
      liveCounterAvailable: order?.liveCounterAvailable ?? false,
    },
    venuePerEvent: order?.venuePerEvent ?? false,
    eventVenues: (order?.eventVenues ?? []).map((row) => ({
      key: `${row.date.toISOString().slice(0, 10)}-${row.mealType}`,
      venue: {
        venueType: row.venueType,
        venueBuildingName: row.venue,
        venueDoorNumber: row.venueDoorNumber ?? "",
        venueTower: row.venueTower ?? "",
        venueFloor: row.venueFloor ?? "",
        completeVenueAddress: row.eventAddress,
        venueLandmark: row.venueLandmark ?? "",
        venueContactName: row.venueContactName,
        venueContactPhone: row.venueContactPhone,
        venueAccessInstructions: row.venueAccessInstructions ?? "",
        cookingInstructions: row.cookingInstructions ?? "",
        gasElectricAvailable: row.gasElectricAvailable,
        liveCounterAvailable: row.liveCounterAvailable,
      },
    })),
    venueDetailsSubmittedAt: submittedAt,
  };
}

/**
 * The customer's "Approve Menu": hands the order to the team. The link is NOT revoked any more: it now carries the
 * Venue & Delivery form, so its expiry is pushed out to give the customer time to fill it in.
 */
export async function approveViaLink(token: string) {
  const link = await resolveApprovalLink(token);
  if (!link.ok || link.stage !== "REVIEW") return { ok: false as const };
  await approveResolvedLink(link);
  return { ok: true as const };
}

async function approveResolvedLink(link: Extract<ResolvedApprovalLink, { ok: true }>) {
  await customerApproves(link.organizationId, link.menuSelectionId);
  await onCustomerMenuAction(link.organizationId, link.orderId, "approved");
  await extendApprovedLink(link.organizationId, link.versionId, link.snapshot.eventEndDate);
  await audit({
    organizationId: link.organizationId,
    action: "menu_selection.customer_approved_via_link",
    recordType: "MenuSelection",
    recordId: link.menuSelectionId,
    after: { versionNumber: link.versionNumber },
  });
}

/** Keeps the version's link alive until at least 30 days from now, or the day after the event, whichever is later. */
async function extendApprovedLink(organizationId: string, versionId: string, eventEndIso: string) {
  const day = 24 * 60 * 60 * 1000;
  const afterEvent = new Date(`${eventEndIso}T00:00:00.000Z`).getTime() + day;
  const expiresAt = new Date(Math.max(Date.now() + APPROVED_LINK_MIN_DAYS * day, Number.isNaN(afterEvent) ? 0 : afterEvent));
  await prisma.secureAccessToken.updateMany({
    where: { organizationId, resourceType: "MENU_APPROVAL", resourceId: versionId, revokedAt: null },
    data: { expiresAt },
  });
}

export { VenueDetailsError, type VenueDetailsInput };

/**
 * The customer's Venue & Delivery form on the approval link. Two steps, so an order is never confirmed before the
 * customer has actually reached the confirmation screen (AJ, 2026-10-14):
 *
 *  1. `saveVenueViaLink` validates and saves the venue columns on the order. Nothing is approved or announced yet, so a
 *     customer who leaves here (or closes the tab on the payment pop-up) leaves the menu unapproved and can come back.
 *  2. `confirmApprovalViaLink` records the approval (a still-unapproved menu is approved here), marks the details as
 *     sent, tells the team and sends the advance payment link. The screen calls it when the customer moves on from the
 *     payment pop-up, or straight away when there is no pop-up.
 *
 * `submitVenueViaLink` does both for callers with nothing in between.
 */
/** What the Venue & Delivery step sends: one venue for the whole order, or one per event, i.e. meal slot (the customer said they differ). */
export type VenueSubmission = VenueDetailsInput | { perEvent: true; events: { key: string; details: VenueDetailsInput }[] };

export async function saveVenueViaLink(token: string, submission: VenueSubmission) {
  const link = await resolveApprovalLink(token);
  if (!link.ok || link.stage === "CONFIRMATION" || !link.orderId) return { ok: false as const };

  const orderId = link.orderId;
  const { phoneCode } = await countryOfKitchen(link.organizationId);
  let mirror: ReturnType<typeof cleanVenue>;
  let perDay: PerEventVenue[] | null = null;
  if ("perEvent" in submission) {
    // One venue for every event (meal slot) of the order, no more and no fewer.
    perDay = cleanEventVenues(link.snapshot.meals.map((meal) => ({ date: meal.date, mealType: meal.mealType })), submission.events, phoneCode);
    mirror = perDay[0].data;
  } else {
    mirror = cleanVenue(submission, "", phoneCode);
  }
  // The venue is an order field: once the order has reached the kitchen the customer's link can't change it (checked in the same
  // transaction as the write, under the menu's lock).
  try {
    await runWhileOrderOpen(link.organizationId, orderId, async (tx) => {
      await tx.order.updateMany({ where: { id: orderId, organizationId: link.organizationId }, data: { ...mirror, venuePerEvent: perDay !== null } });
      await writeEventVenues(tx, orderId, perDay);
    });
  } catch (error) {
    if (error instanceof OrderLockedError) return { ok: false as const };
    throw error;
  }
  return { ok: true as const };
}

/** Step 2: the customer reached the confirmation. Records the approval and the venue details as sent. Once only. */
export async function confirmApprovalViaLink(token: string) {
  const link = await resolveApprovalLink(token);
  if (!link.ok || link.stage === "CONFIRMATION" || !link.orderId) return { ok: false as const };

  const order = await prisma.order.findFirst({
    where: { id: link.orderId, organizationId: link.organizationId },
    select: { venue: true, venueType: true, eventAddress: true },
  });
  // The details must have been saved first (step 1); nothing is confirmed without them.
  if (!order || !order.venueType || !order.venue || !order.eventAddress) return { ok: false as const };

  // The approval is recorded here, once the customer has got this far (a hand-off the team already made is refused by the transition).
  if (link.stage === "REVIEW") await approveResolvedLink(link);

  // Claimed in one statement so a double confirm can't run twice. A menu sent again after changes already carries the
  // earlier round's timestamp, so that case (REVIEW) is claimed by the approval above instead.
  try {
    if (link.stage === "VENUE") {
      const claimed = await runWhileOrderOpen(link.organizationId, link.orderId, (tx) =>
        tx.order.updateMany({ where: { id: link.orderId!, organizationId: link.organizationId, venueDetailsSubmittedAt: null }, data: { venueDetailsSubmittedAt: new Date() } }),
      );
      if (claimed.count === 0) return { ok: false as const };
    } else {
      await prisma.order.updateMany({ where: { id: link.orderId, organizationId: link.organizationId }, data: { venueDetailsSubmittedAt: new Date() } });
    }
  } catch (error) {
    if (error instanceof OrderLockedError) return { ok: false as const };
    throw error;
  }

  await addMenuApprovalNote(link.organizationId, link.menuSelectionId, {
    authorType: "CUSTOMER",
    authorName: link.snapshot.customerName,
    body: "Sent the venue and delivery details.",
    versionNumber: link.versionNumber,
  });
  await onCustomerMenuAction(link.organizationId, link.orderId, "venue_details_submitted");
  await audit({
    organizationId: link.organizationId,
    action: "order.venue_details_submitted_via_link",
    recordType: "Order",
    recordId: link.orderId,
    after: { venue: order.venue, venueType: order.venueType, eventAddress: order.eventAddress },
  });
  await sendAdvancePaymentLink(link.organizationId, link.orderId);
  return { ok: true as const };
}

export async function submitVenueViaLink(token: string, input: VenueSubmission) {
  const saved = await saveVenueViaLink(token, input);
  if (!saved.ok) return saved;
  return confirmApprovalViaLink(token);
}

/**
 * The menu is final, so the customer is also sent a payment link for the advance (when the kitchen has set up
 * Razorpay or UPI). They can pay on the confirmation page right away or later from this link. Never blocks the approval.
 */
async function sendAdvancePaymentLink(organizationId: string, orderId: string) {
  try {
    const settings = await getPaymentSettingsView(organizationId);
    if (!settings.customersCanPay) return;
    const { link, url } = await createPaymentLink({ organizationId, orderId, kind: "ADVANCE" });
    await sendPaymentLink({ organizationId, orderId, url, amount: Number(link.amount) });
  } catch (error) {
    console.error("[menu-approval] advance payment link not sent", error);
  }
}

/**
 * After approving, the customer may still ask about the approved menu ("Request Menu Changes"). This only leaves a note
 * and a notification for the team: the approved menu's status is not touched, the team decides whether to reopen it.
 */
export async function askAboutApprovedMenuViaLink(token: string, note: string) {
  const link = await resolveApprovalLink(token);
  if (!link.ok || link.stage === "REVIEW") return { ok: false as const };
  // A Completed or Cancelled order is closed: the link already stops resolving for it, and the note write checks again under the
  // menu's lock, so a delivery landing between the two is still refused. Existing notes stay as they are.
  try {
    await addNoteToOpenOrder(
      link.organizationId,
      link.menuSelectionId,
      { authorType: "CUSTOMER", authorName: link.snapshot.customerName, body: note, versionNumber: link.versionNumber },
      { alsoClosed: ["CANCELLED"] },
    );
  } catch (error) {
    if (error instanceof OrderCompletedError || error instanceof OrderClosedError) return { ok: false as const };
    throw error;
  }
  await onCustomerMenuAction(link.organizationId, link.orderId, "change_asked_after_approval", { note });
  await audit({
    organizationId: link.organizationId,
    action: "menu_selection.change_asked_after_approval_via_link",
    recordType: "MenuSelection",
    recordId: link.menuSelectionId,
    after: { versionNumber: link.versionNumber, note },
  });
  return { ok: true as const };
}

/** The customer's "Request Changes": back to the team as Pending Review, with their note. */
export async function requestChangesViaLink(token: string, note: string) {
  const link = await resolveApprovalLink(token);
  if (!link.ok || link.stage !== "REVIEW") return { ok: false as const };
  await customerRequestsChanges(link.organizationId, link.menuSelectionId, note);
  await revokeVersionTokens(link.organizationId, [link.versionId]);
  await onCustomerMenuAction(link.organizationId, link.orderId, "changes_requested", { note });
  await audit({
    organizationId: link.organizationId,
    action: "menu_selection.customer_changes_requested_via_link",
    recordType: "MenuSelection",
    recordId: link.menuSelectionId,
    after: { versionNumber: link.versionNumber, note },
  });
  return { ok: true as const };
}

/** What the Order page needs to show and drive the menu-approval step, or null if the order has no menu selection yet. */
export async function getOrderMenuApproval(organizationId: string, orderId: string) {
  const selection = await prisma.menuSelection.findFirst({
    where: { organizationId, event: { orderId } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      status: true,
      kitchenProductionStatus: true,
      currentVersion: true,
      _count: { select: { versions: true } },
      versions: { orderBy: { versionNumber: "desc" }, select: { versionNumber: true, status: true, note: true, sentAt: true, supersededAt: true } },
    },
  });
  if (!selection) return null;
  const order = await prisma.order.findFirst({ where: { id: orderId, organizationId }, select: { venueDetailsSubmittedAt: true } });
  return {
    venueDetailsSubmittedAt: order?.venueDetailsSubmittedAt ?? null,
    versions: selection.versions,
    menuSelectionId: selection.id,
    status: selection.status,
    kitchenProductionStatus: selection.kitchenProductionStatus,
    currentVersion: selection.currentVersion,
    versionCount: selection._count.versions,
    approvalUrl: await getActiveApprovalUrl(organizationId, selection.id),
  };
}
