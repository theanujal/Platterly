import "server-only";
import { prisma } from "@/lib/db";
import type { OrderStatus } from "@/generated/prisma/enums";
import { notify } from "@/lib/notifications/notify";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";
import { orderBalance } from "@/modules/payments/payment";
import { canonicalUrl } from "@/lib/seo/canonical";
import { unsubscribeUrl } from "@/lib/notifications/unsubscribe";
import { canSendPromotions, isPromotionalEvent } from "./opt-out";
import { opsBillingOn } from "@/modules/ops-link/config";
import { normalizePhone } from "@/lib/phone";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { ABANDONED_AFTER_MS } from "@/modules/menu-approvals/storefront-draft-constants";
import { approvedOrderEmailDetails } from "./approved-order-details";
import { sensitiveKeysFor } from "@/modules/roles/role-grants";
import type { SensitiveKey } from "@/lib/auth/role-matrix";
import { allowedLocales } from "@platterly/messages";
import { notificationLine } from "../../../packages/messages/notification-line";
import { resolveLocale } from "@/i18n/resolve";
import { translatorFor } from "@/i18n/translator";
import { notificationText, type NotificationKey, type TextParams } from "./notification-text";

/**
 * Chunk 16: who gets told what, and when. Every business event that sends a message calls ONE function here, so the
 * customer / kitchen-team split, the roles and the wording of in-app alerts live in a single file. The channel
 * switches (connected, active, per-message) are enforced inside `notify()`, not here.
 *
 * A notification must never break the action that caused it, so each trigger swallows and logs its own errors.
 */

/**
 * Every team alert goes to every active team member, whatever their role (AJ, 2026-10-04). `roles` stays an optional
 * filter on `notifyTeam` / `teamMembers` in case a message ever needs to be narrowed again.
 */

// Event and task dates are stored as UTC midnight of their calendar day, so they are read back in UTC for every business.
const DATE_FORMAT = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const formatDate = (d: Date | null | undefined) => (d ? DATE_FORMAT.format(d) : undefined);
/** The same stored calendar day as `YYYY-MM-DD`: what an alert's `*Date` text params hold. */
const dayOf = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : undefined);

/**
 * The push's own title/message in the recipient's saved language (English when none, or when production offers only English). The bell and emails keep the English.
 * It re-renders from the full `textParams` (any amount included): safe only because `teamMembers(..., requires)` already dropped roles without the right.
 */
function pushPayload<P extends object>(payload: P, text: AlertText, savedLocale: string | null | undefined) {
  const locale = resolveLocale({ saved: savedLocale, cookie: undefined, acceptLanguage: null }, allowedLocales(process.env.NODE_ENV === "production"));
  return locale === "en" ? payload : ({ ...payload, ...notificationLine(translatorFor(locale), locale, text) } as P);
}

/** What an in-app/push alert carries: English `title`/`message` (old builds, emails) plus the key and raw params the app formats in the person's language. */
type AlertText = { title: string; message: string; textKey?: NotificationKey; textParams?: TextParams };

async function safely(label: string, run: () => Promise<void>) {
  try {
    await run();
  } catch (error) {
    console.error(`[notifications] ${label} failed:`, error);
  }
}

// --- building blocks --------------------------------------------------------------------------------------

export interface OrderContext {
  kitchenName: string;
  customerId: string;
  customerName: string;
  customerEmail: string | null;
  customerPhone: string;
  orderNumber?: string;
  eventDate?: string;
  /** The event day as `YYYY-MM-DD` (UTC calendar day), for alert text params; `eventDate` stays the formatted English for emails. */
  eventDay?: string;
  eventAddress?: string;
  eventType?: string;
  amount: number;
  balance: number;
  /** The kitchen's currency (W4), for the amounts above. */
  currency: string;
  orderId: string;
}

export async function loadOrderContext(organizationId: string, orderId: string): Promise<OrderContext> {
  const [order, org, money] = await Promise.all([
    prisma.order.findFirstOrThrow({
      where: { id: orderId, organizationId },
      select: { orderNumber: true, eventStartDate: true, eventAddress: true, venue: true, eventType: { select: { name: true } }, customer: { select: { id: true, name: true, email: true, phone: true } } },
    }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, currency: true } }),
    orderBalance(organizationId, orderId),
  ]);
  return {
    kitchenName: org.name,
    customerId: order.customer.id,
    customerName: order.customer.name,
    customerEmail: order.customer.email,
    customerPhone: order.customer.phone,
    orderNumber: order.orderNumber ?? undefined,
    eventDate: formatDate(order.eventStartDate),
    eventDay: dayOf(order.eventStartDate),
    eventAddress: order.eventAddress ?? order.venue ?? undefined,
    eventType: order.eventType?.name,
    amount: money.total,
    balance: money.balance,
    currency: org.currency,
    orderId,
  };
}

/** The fields every customer/kitchen email template reads (see `EmailData`). */
export function emailPayload(c: OrderContext, extra: Record<string, unknown> = {}) {
  return {
    orderId: c.orderId,
    kitchenName: c.kitchenName,
    customerName: c.customerName,
    orderNumber: c.orderNumber,
    eventDate: c.eventDate,
    eventAddress: c.eventAddress,
    eventType: c.eventType,
    amount: c.amount,
    balance: c.balance,
    currency: c.currency,
    unsubscribeUrl: unsubscribeUrl(c.customerId),
    ...extra,
  };
}

/** Active team members holding any of these roles. */
export async function teamMembers(organizationId: string, roles?: string[], requires?: SensitiveKey) {
  const all = await prisma.member.findMany({
    where: { organizationId, ...(roles ? { role: { in: roles } } : {}), disabledAt: null },
    select: { role: true, user: { select: { id: true, email: true, locale: true } } },
  });
  // A message that carries an amount goes only to people allowed to see that kind of figure (AJ, 2026-10-17).
  const members = requires ? (await Promise.all(all.map(async (m) => ((await sensitiveKeysFor(organizationId, m.role))[requires] ? m : null)))).filter((m): m is (typeof all)[number] => m !== null) : all;
  const seen = new Set<string>();
  return members.map((m) => ({ ...m.user, role: m.role })).filter((u) => (seen.has(u.id) ? false : (seen.add(u.id), true)));
}

type Payload = Record<string, string | number | boolean | null | undefined>;

/** Email to a customer. WhatsApp never goes to customers, only to the kitchen's own team (AJ, 2026-10-09). */
export async function notifyCustomer(params: { organizationId: string; event: string; customerId?: string; email?: string | null; payload: Payload }) {
  // Promotional messages respect the customer's opt-out; everything they asked for is unaffected.
  if (isPromotionalEvent(params.event) && !(params.customerId && (await canSendPromotions(params.customerId)))) return;
  const payload = JSON.parse(JSON.stringify(params.payload));
  if (params.email) await notify({ organizationId: params.organizationId, channel: "EMAIL", event: params.event, recipient: { email: params.email }, payload });
}

/** The one number the kitchen's WhatsApp messages go to: the business's mobile number from onboarding, else the owner's signup phone (Sharath, 2026-10-23). */
export async function kitchenWhatsAppPhone(organizationId: string): Promise<string | null> {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { contactPhone: true } });
  if (org?.contactPhone) return normalizePhone(org.contactPhone);
  const owner = await prisma.member.findFirst({ where: { organizationId, role: "owner", disabledAt: null }, orderBy: { createdAt: "asc" }, select: { user: { select: { phone: true } } } });
  return owner?.user.phone ? normalizePhone(owner.user.phone) : null;
}

/** One WhatsApp message to the kitchen. `params` fill the template's {{1}}, {{2}}... (see whatsapp/templates.ts). */
export async function notifyKitchenWhatsApp(organizationId: string, event: string, params: unknown[], dedupeKey?: string) {
  const phone = await kitchenWhatsAppPhone(organizationId);
  if (!phone) return;
  await notify({ organizationId, channel: "WHATSAPP", event, recipient: { phone }, payload: JSON.parse(JSON.stringify({ whatsappParams: params, ...(dedupeKey ? { dedupeKey } : {}) })) });
}

/** In-app (one row per person, so the bell can show each their own) and optionally email, to the team by role. */
export async function notifyTeam(params: { organizationId: string; roles?: string[]; /** Only people who hold this sensitive-data right are told (a message that carries an amount or a price). */ requires?: SensitiveKey; event: string; text: AlertText; email?: boolean; push?: boolean; payload: Payload }) {
  const { title, message, textKey, textParams } = params.text;
  const shared = { ...params.payload, title, message, textKey, textParams };
  for (const user of await teamMembers(params.organizationId, params.roles, params.requires)) {
    // Each person is sent only the figures their role may see (AJ, 2026-10-17): an order amount or a balance is dropped from the payload for a role without that right (the email lines for them simply do not appear).
    const keys = await sensitiveKeysFor(params.organizationId, user.role);
    const own: Record<string, unknown> = { ...shared };
    if (!keys.orderPrices && !keys.paymentDetails) delete own.amount;
    if (!keys.orderPrices) delete own.total;
    if (!keys.paymentDetails) delete own.balance;
    const payload = JSON.parse(JSON.stringify(own));
    await notify({ organizationId: params.organizationId, channel: "IN_APP", event: params.event, recipient: { userId: user.id }, payload });
    if (params.push !== false) await notify({ organizationId: params.organizationId, channel: "PUSH", event: params.event, recipient: { userId: user.id }, payload: pushPayload(payload, params.text, user.locale) });
    if (params.email) await notify({ organizationId: params.organizationId, channel: "EMAIL", event: params.event, recipient: { email: user.email, userId: user.id }, payload });
  }
}

/** A notice about the kitchen's account, to the whole team: bell, push and (if switched on) email. */
export function onSystemAlert(organizationId: string, alert: AlertText & { href?: string; event?: string }) {
  return safely("onSystemAlert", async () => {
    const href = alert.href ?? "/settings/subscription";
    await notifyTeam({
      organizationId,
      event: "system.alert",
      email: true,
      text: alert,
      payload: { href, url: canonicalUrl(href), kind: alert.event ?? "general" },
    });
  });
}

/** Platterly suspended, re-activated or deactivated a kitchen: the team is told. (Platform staff made the change in Ops, so they need no alert.) */
export function onTenantStatusChanged(organizationId: string, status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") {
  return safely("onTenantStatusChanged", async () => {
    const key = ({ SUSPENDED: "tenantSuspended", DEACTIVATED: "tenantDeactivated", ACTIVE: "tenantActive" } satisfies Record<typeof status, NotificationKey>)[status];
    await onSystemAlert(organizationId, { ...notificationText(key), event: `tenant.${status.toLowerCase()}` });
  });
}

/** A kitchen moved to another plan (not the trial that comes with sign-up). */
export function onPlanChanged(organizationId: string, planName: string, previousPlanName: string | null) {
  return safely("onPlanChanged", async () => {
    await onSystemAlert(organizationId, {
      ...notificationText("planChanged", { plan: planName, previousPlan: previousPlanName ?? undefined }),
      event: "plan.changed",
    });
  });
}

/** The Platterly team switched a message channel off for this kitchen. */
export function onProviderDisconnected(organizationId: string, channel: string) {
  return onSystemAlert(organizationId, {
    ...notificationText("providerDisconnected", { channel }),
    href: `/settings/communication/${channel.toLowerCase()}-settings`,
    event: "provider.disconnected",
  });
}

// --- triggers ---------------------------------------------------------------------------------------------

/** A new order exists (storefront submit, admin-created, converted quotation). */
export function onOrderCreated(organizationId: string, orderId: string, options: { customerEmail?: boolean } = {}) {
  return safely("onOrderCreated", async () => {
    const c = await loadOrderContext(organizationId, orderId);
    // A converted quotation tells the customer in its own email (onQuotationConverted), so the generic one is skipped.
    if (options.customerEmail !== false) await notifyCustomer({ organizationId, event: "order.created", email: c.customerEmail, payload: emailPayload(c) });
    await notifyTeam({
      organizationId,
      event: "order.new_alert",
      email: true,
      text: notificationText("orderNew", { customerName: c.customerName, orderNumber: c.orderNumber, eventDate: c.eventDay }),
      payload: emailPayload(c),
    });
    await notifyKitchenWhatsApp(organizationId, "order.new_alert", [c.orderNumber, c.customerName, c.eventDate]);
  });
}

/** The quotation the customer accepted became an order: thank them and give them the order number (switched by Settings -> Email -> Order Accepted). */
export function onQuotationConverted(organizationId: string, orderId: string) {
  return safely("onQuotationConverted", async () => {
    const c = await loadOrderContext(organizationId, orderId);
    await notifyCustomer({ organizationId, event: "quotation.converted", email: c.customerEmail, payload: emailPayload(c) });
  });
}

const CUSTOMER_STATUS_UPDATES = new Set(["APPROVED", "SENT_TO_KITCHEN", "COMPLETED", "CANCELLED"]);

/** The order's status changed (automatic follow-the-menu or set by hand). */
export function onOrderStatusChanged(organizationId: string, orderId: string, status: string, note?: string | null) {
  return safely("onOrderStatusChanged", async () => {
    if (!CUSTOMER_STATUS_UPDATES.has(status)) return;
    const c = await loadOrderContext(organizationId, orderId);
    // The approved email carries the menu, venue, prices, share link and kitchen contact; if they cannot be read it falls back to the short one.
    const approved = status === "APPROVED" ? await approvedOrderEmailDetails(organizationId, orderId).catch(() => null) : null;
    await notifyCustomer({ organizationId, event: "order.status_changed", email: c.customerEmail, payload: emailPayload(c, { status, note: note ?? undefined, ...(approved ? { approved } : {}) }) });
    if (status === "SENT_TO_KITCHEN") {
      await notifyTeam({
        organizationId,
          event: "order.sent_to_kitchen",
        text: notificationText("orderSentToKitchen", { customerName: c.customerName, orderNumber: c.orderNumber, eventDate: c.eventDay }),
        payload: emailPayload(c),
      });
      await notifyKitchenWhatsApp(organizationId, "order.sent_to_kitchen", [c.orderNumber, c.customerName, c.eventDate]);
    }
  });
}

/** The team sent a menu version to the customer for approval. */
export function onMenuSentForApproval(organizationId: string, orderId: string, versionNumber: number) {
  return safely("onMenuSentForApproval", async () => {
    const c = await loadOrderContext(organizationId, orderId);
    await notifyKitchenWhatsApp(organizationId, "menu_approval.sent", [c.orderNumber, c.customerName, versionNumber]);
  });
}

/** The customer opened their approval link and acted (approved, asked for changes, sent venue details...). */
export function onCustomerMenuAction(organizationId: string, orderId: string | null, kind: "approved" | "changes_requested" | "change_asked_after_approval" | "venue_details_submitted", extra: Payload = {}) {
  const key = ({ approved: "menuApproved", changes_requested: "menuChangesRequested", change_asked_after_approval: "menuChangeAfterApproval", venue_details_submitted: "venueDetailsReceived" } satisfies Record<typeof kind, NotificationKey>)[kind];
  return safely("onCustomerMenuAction", async () => {
    if (!orderId) return;
    const c = await loadOrderContext(organizationId, orderId);
    await notifyTeam({
      organizationId,
      event: `menu_approval.${kind}`,
      text: notificationText(key, { customerName: c.customerName, orderNumber: c.orderNumber }),
      payload: emailPayload(c, extra),
    });
    if (kind === "approved") await notifyKitchenWhatsApp(organizationId, "menu_approval.approved", [c.customerName, c.orderNumber]);
  });
}

/** The customer accepted / rejected / asked changes on a quotation. */
export function onQuotationResponded(organizationId: string, quotationId: string, status: "ACCEPTED" | "REJECTED" | "CHANGES_REQUESTED") {
  const key = ({ ACCEPTED: "quotationAccepted", REJECTED: "quotationRejected", CHANGES_REQUESTED: "quotationChangesRequested" } satisfies Record<typeof status, NotificationKey>)[status];
  return safely("onQuotationResponded", async () => {
    const q = await prisma.quotation.findFirstOrThrow({ where: { id: quotationId, organizationId }, select: { customer: { select: { name: true } } } });
    await notifyTeam({
      organizationId,
      event: `quotation.${status.toLowerCase()}`,
      text: notificationText(key, { customerName: q.customer.name }),
      payload: { quotationId },
    });
  });
}

/** A payment landed (Razorpay confirmed) or a UPI claim is waiting for the team. */
export function onPaymentActivity(organizationId: string, orderId: string, amount: number, kind: "received" | "upi_claimed") {
  return safely("onPaymentActivity", async () => {
    const c = await loadOrderContext(organizationId, orderId);
    const { money } = formatFor(await getKitchenMoney(organizationId));
    await notifyTeam({
      organizationId,
      event: kind === "received" ? "payment.received" : "payment.upi_claimed",
      requires: "paymentDetails",
      email: true,
      text: notificationText(kind === "received" ? "paymentReceived" : "paymentUpiClaimed", { customerName: c.customerName, orderNumber: c.orderNumber, amount: money(amount) }),
      payload: emailPayload(c, { amount }),
    });
    if (kind === "received") await notifyKitchenWhatsApp(organizationId, "payment.received", [c.customerName, money(amount), c.orderNumber]);
  });
}

/** The order's confirmed payments now add up to more than its total (a customer paid twice through two open checkouts): the team checks and refunds. In-app + push only (no email or WhatsApp template for it); each payment still sends its own "Payment received". */
export function onOrderOverpaid(organizationId: string, orderId: string, paid: number, total: number) {
  return safely("onOrderOverpaid", async () => {
    const c = await loadOrderContext(organizationId, orderId);
    const { money } = formatFor(await getKitchenMoney(organizationId));
    await notifyTeam({
      organizationId,
      event: "payment.overpaid",
      requires: "paymentDetails",
      text: notificationText("paymentOverpaid", { customerName: c.customerName, orderNumber: c.orderNumber, paid: money(paid), total: money(total) }),
      payload: emailPayload(c, { paid, total }),
    });
  });
}

// --- staffing, tasks and dispatch (Chunk 19) --------------------------------------------------------------

/** In-app + push to one person (not the whole team): "you were scheduled", "a task is yours". */
export async function notifyUser(params: { organizationId: string; userId: string; event: string; text: AlertText; payload: Payload }) {
  const { title, message, textKey, textParams } = params.text;
  const payload = JSON.parse(JSON.stringify({ ...params.payload, title, message, textKey, textParams }));
  await notify({ organizationId: params.organizationId, channel: "IN_APP", event: params.event, recipient: { userId: params.userId }, payload });
  // Production offers English only: no locale lookup then.
  const saved = allowedLocales(process.env.NODE_ENV === "production").length === 1 ? null : await prisma.user.findUnique({ where: { id: params.userId }, select: { locale: true } });
  await notify({ organizationId: params.organizationId, channel: "PUSH", event: params.event, recipient: { userId: params.userId }, payload: pushPayload(payload, params.text, saved?.locale) });
}

/** What a staffing / task / dispatch message calls the event, in parts (the message words "X for Y" itself): the order number if any, the event's own name, the customer. */
async function loadEventLabel(organizationId: string, eventId: string) {
  const e = await prisma.event.findFirstOrThrow({ where: { id: eventId, organizationId }, select: { name: true, startDate: true, order: { select: { orderNumber: true } }, customer: { select: { name: true } } } });
  return { event: { orderNumber: e.order?.orderNumber ?? undefined, eventName: e.name, customerName: e.customer.name }, day: dayOf(e.startDate) };
}

/** The login user behind a Member id (floor staff have no login and get no alert). */
async function userOfMember(organizationId: string, memberId: string | null | undefined) {
  if (!memberId) return null;
  const m = await prisma.member.findFirst({ where: { id: memberId, organizationId, disabledAt: null }, select: { userId: true } });
  return m?.userId ?? null;
}

/** A team member with a login was put on an event. Only they are told, and not when they scheduled themselves. */
export function onStaffAssigned(organizationId: string, eventId: string, memberId: string | null, duty: string, actorUserId: string) {
  return safely("onStaffAssigned", async () => {
    const userId = await userOfMember(organizationId, memberId);
    if (!userId || userId === actorUserId) return;
    const { event, day } = await loadEventLabel(organizationId, eventId);
    await notifyUser({
      organizationId,
      userId,
      event: "staff.assigned",
      text: notificationText("staffAssigned", { ...event, eventDate: day, duty }),
      payload: { href: `/staff/events/${eventId}`, eventId },
    });
  });
}

/** A task was given to someone with a login. Floor staff have no login, so the kitchen team passes it on. */
export function onTaskAssigned(organizationId: string, eventId: string, assignmentId: string | null | undefined, title: string, dueDate: Date | null, actorUserId: string) {
  return safely("onTaskAssigned", async () => {
    if (!assignmentId) return;
    const assignment = await prisma.staffAssignment.findFirst({ where: { id: assignmentId, organizationId }, select: { memberId: true } });
    const userId = await userOfMember(organizationId, assignment?.memberId);
    if (!userId || userId === actorUserId) return;
    const { event } = await loadEventLabel(organizationId, eventId);
    await notifyUser({
      organizationId,
      userId,
      event: "task.assigned",
      text: notificationText("taskAssigned", { ...event, taskTitle: title, dueDate: dayOf(dueDate) }),
      payload: { href: `/staff/events/${eventId}`, eventId },
    });
  });
}

/** The vehicle left or the food arrived. Everyone on the team is told, in-app and by push. */
export function onDispatchChanged(organizationId: string, eventId: string, status: "DISPATCHED" | "DELIVERED", driverName?: string | null, eventTitle?: string) {
  return safely("onDispatchChanged", async () => {
    const { event } = await loadEventLabel(organizationId, eventId);
    await notifyTeam({
      organizationId,
      event: status === "DISPATCHED" ? "logistics.dispatched" : "logistics.delivered",
      // An order with several events: `eventTitle` says which one left or arrived.
      text: status === "DISPATCHED" ? notificationText("foodDispatched", { ...event, eventTitle, driverName: driverName ?? undefined }) : notificationText("foodDelivered", { ...event, eventTitle }),
      payload: { href: `/staff/events/${eventId}`, eventId },
    });
    // The customer is told when the food leaves (not on delivery). Switched by Settings -> Email -> Food Dispatched.
    if (status === "DISPATCHED") {
      const event = await prisma.event.findFirst({ where: { id: eventId, organizationId }, select: { orderId: true } });
      if (event?.orderId) {
        const c = await loadOrderContext(organizationId, event.orderId);
        await notifyCustomer({ organizationId, event: "logistics.dispatched_customer", email: c.customerEmail, payload: emailPayload(c, { driverName: driverName ?? undefined }) });
      }
    }
  });
}

/** A visitor left their details on the public link: the team is told once (email, bell, push). */
export function onNewLead(organizationId: string, customerId: string, eventDate?: string) {
  return safely("onNewLead", async () => {
    const customer = await prisma.customer.findFirst({ where: { id: customerId, organizationId }, select: { name: true, phone: true, email: true } });
    if (!customer) return;
    await notifyTeam({
      organizationId,
      event: "lead.new",
      email: true,
      text: notificationText("leadNew", { customerName: customer.name }),
      payload: { href: `/customers/${customerId}`, url: canonicalUrl(`/customers/${customerId}`), customerName: customer.name, phone: customer.phone, email: customer.email ?? undefined, eventDate },
    });
  });
}

// --- scheduled: reminders and payment dues ---------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
/** Per-run cache of each business's time zone, so a run reads each setting once. */
function zoneLookup() {
  const zones = new Map<string, string>();
  return async (organizationId: string) => {
    let zone = zones.get(organizationId);
    if (!zone) {
      zone = await getTenantTimeZone(organizationId);
      zones.set(organizationId, zone);
    }
    return zone;
  };
}

/** Midnight (UTC) of the calendar day `offsetDays` from `now` in `zone`, matching how event dates are stored. */
function dayIn(zone: string, now: Date, offsetDays: number): Date {
  return new Date(todayStartInZone(now, zone).getTime() + offsetDays * DAY_MS);
}

/** Dates stored as UTC midnight that can be "day N" in some zone: every zone is within UTC-12..+14, so a day either side covers them all. */
const zoneWindow = (now: Date, offset: number) => ({ gte: new Date(todayStartInZone(now, "UTC").getTime() + (offset - 1) * DAY_MS), lt: new Date(todayStartInZone(now, "UTC").getTime() + (offset + 2) * DAY_MS) });

/** True when `date` is day `offset` from today in the business's own zone. */
async function isDay(zoneOf: (id: string) => Promise<string>, organizationId: string, date: Date | null, now: Date, offset: number): Promise<boolean> {
  if (!date) return false;
  const start = dayIn(await zoneOf(organizationId), now, offset).getTime();
  return date.getTime() >= start && date.getTime() < start + DAY_MS;
}

async function alreadySent(organizationId: string, event: string, dedupeKey: string): Promise<boolean> {
  const found = await prisma.notification.findFirst({ where: { organizationId, event, payload: { path: ["dedupeKey"], equals: dedupeKey } }, select: { id: true } });
  return found !== null;
}

const OPEN_STATUSES: readonly OrderStatus[] = ["PENDING_REVIEW", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "SENT_TO_KITCHEN"];
/** Money is still owed on a finished order too, so payment reminders cover everything except cancelled. */
const BILLABLE_STATUSES: readonly OrderStatus[] = [...OPEN_STATUSES, "COMPLETED"];

export interface DueRunResult {
  trialNotices: number;
  planNotices: number;
  eventReminders: number;
  paymentDue: number;
  paymentOverdue: number;
  taskDue: number;
  taskOverdue: number;
  kitchenWhatsApp: number;
  incompleteBookings: number;
}

/**
 * Called by the cron endpoint every few minutes. Each message is sent once: it carries a `dedupeKey`
 * (order + kind) and a run skips any order that already has a notification with it.
 *   event reminder: 2 days and 1 day before the event (customer by email/WhatsApp, kitchen in-app)
 *   payment due:    3 days before the event while a balance is open
 *   payment overdue: the day after the event while a balance is open
 */
/**
 * "3 events to cater tomorrow" every day, and one overdue-payments digest on Mondays, per kitchen (owner's phone). Each
 * kitchen's day, 8 am and Monday follow its own time zone.
 */
async function sendKitchenWhatsAppDigests(now: Date, zoneOf: (id: string) => Promise<string>): Promise<number> {
  let sent = 0;
  const localHour = async (organizationId: string) =>
    Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: await zoneOf(organizationId) }).format(now));
  const isLocalMonday = async (organizationId: string) => dayIn(await zoneOf(organizationId), now, 0).getUTCDay() === 1;
  const ready = new Map<string, boolean>();
  const isReady = async (organizationId: string) => {
    if (!ready.has(organizationId)) ready.set(organizationId, (await localHour(organizationId)) >= 8);
    return ready.get(organizationId)!;
  };

  const tomorrow = await prisma.order.findMany({
    where: { status: { in: [...OPEN_STATUSES] }, eventStartDate: zoneWindow(now, 1) },
    select: { organizationId: true, eventStartDate: true, customer: { select: { name: true } }, eventType: { select: { name: true } } },
  });
  const byKitchen = new Map<string, string[]>();
  for (const o of tomorrow) {
    if (!(await isReady(o.organizationId)) || !(await isDay(zoneOf, o.organizationId, o.eventStartDate, now, 1))) continue;
    byKitchen.set(o.organizationId, [...(byKitchen.get(o.organizationId) ?? []), `${o.customer.name}${o.eventType ? ` (${o.eventType.name})` : ""}`]);
  }
  for (const [organizationId, events] of byKitchen) {
    const dayKey = dayIn(await zoneOf(organizationId), now, 0).toISOString().slice(0, 10);
    const key = `${organizationId}:tomorrow:${dayKey}`;
    if (await alreadySent(organizationId, "event.tomorrow_summary", key)) continue;
    await safely("tomorrow summary", async () => {
      const list = events.length > 5 ? `${events.slice(0, 5).join(", ")} and ${events.length - 5} more` : events.join(", ");
      await notifyKitchenWhatsApp(organizationId, "event.tomorrow_summary", [events.length, list], key);
      sent += 1;
    });
  }

  // Past events up to a year back; each kitchen's own "today" decides which ones are over.
  const past = await prisma.order.findMany({
    where: { status: { in: [...BILLABLE_STATUSES] }, eventStartDate: { gte: zoneWindow(now, -365).gte, lt: zoneWindow(now, 0).lt } },
    select: { id: true, organizationId: true, eventStartDate: true },
  });
  const totals = new Map<string, { count: number; balance: number }>();
  for (const { id, organizationId, eventStartDate } of past) {
    if (!(await isReady(organizationId)) || !(await isLocalMonday(organizationId))) continue;
    if (!eventStartDate || eventStartDate >= dayIn(await zoneOf(organizationId), now, 0)) continue;
    const { balance } = await orderBalance(organizationId, id);
    if (balance > 0) totals.set(organizationId, { count: (totals.get(organizationId)?.count ?? 0) + 1, balance: (totals.get(organizationId)?.balance ?? 0) + balance });
  }
  for (const [organizationId, { count, balance }] of totals) {
    const dayKey = dayIn(await zoneOf(organizationId), now, 0).toISOString().slice(0, 10);
    const key = `${organizationId}:overdue:${dayKey}`;
    if (await alreadySent(organizationId, "payment.overdue_digest", key)) continue;
    await safely("overdue digest", async () => {
      await notifyKitchenWhatsApp(organizationId, "payment.overdue_digest", [count, formatFor(await getKitchenMoney(organizationId)).money(balance)], key);
      sent += 1;
    });
  }
  return sent;
}

export async function runDueNotifications(now: Date = new Date()): Promise<DueRunResult> {
  const result: DueRunResult = { trialNotices: 0, planNotices: 0, eventReminders: 0, paymentDue: 0, paymentOverdue: 0, taskDue: 0, taskOverdue: 0, kitchenWhatsApp: 0, incompleteBookings: 0 };

  // With OPS_BILLING on, ops owns the subscription and sends these emails itself (docs/ops-contract.md 9), so the local
  // trial and paid-plan notices below are skipped: the rows they read are no longer the truth.
  const opsSendsPlanNotices = opsBillingOn();
  const zoneOf = zoneLookup();

  // Trial ending: 3 days and 1 day before, and once it has ended.
  const trials = opsSendsPlanNotices ? [] : await prisma.subscription.findMany({
    where: { status: "TRIALING", endDate: null, trialEndsAt: { not: null } },
    select: { id: true, organizationId: true, trialEndsAt: true },
  });
  for (const trial of trials) {
    const ends = trial.trialEndsAt!;
    const zone = await zoneOf(trial.organizationId);
    const daysLeft = Math.round((dayIn(zone, ends, 0).getTime() - dayIn(zone, now, 0).getTime()) / DAY_MS);
    const stage = daysLeft === 3 ? "3" : daysLeft === 1 ? "1" : daysLeft < 0 && daysLeft >= -7 ? "ended" : null;
    if (!stage) continue;
    const key = `${trial.id}:trial:${stage}`;
    if (await alreadySent(trial.organizationId, "system.alert", key)) continue;
    await safely("trial notice", async () => {
      const text = stage === "ended" ? notificationText("trialEnded") : notificationText("trialEnding", { days: Number(stage) });
      await notifyTeam({ organizationId: trial.organizationId, event: "system.alert", email: true, text, payload: { href: "/subscribe", url: canonicalUrl("/subscribe"), dedupeKey: key } });
      result.trialNotices += 1;
    });
  }

  // Paid plan ending (Chunk 20): 3 days and 1 day before the paid period runs out, and once it has. Renewing moves the
  // period end, which starts a fresh set of keys. After the period ends there are 7 days of grace (AJ, 2026-10-12): "ended"
  // says so, "last" warns on the last day, "paused" says the account is now paused.
  const paid = opsSendsPlanNotices ? [] : await prisma.subscription.findMany({
    where: { status: "ACTIVE", endDate: null, currentPeriodEnd: { not: null } },
    select: { id: true, organizationId: true, currentPeriodEnd: true },
  });
  for (const plan of paid) {
    const ends = plan.currentPeriodEnd!;
    const zone = await zoneOf(plan.organizationId);
    const daysLeft = Math.round((dayIn(zone, ends, 0).getTime() - dayIn(zone, now, 0).getTime()) / DAY_MS);
    const stage = daysLeft === 3 ? "3" : daysLeft === 1 ? "1" : daysLeft < 0 && daysLeft >= -5 ? "ended" : daysLeft === -6 ? "last" : daysLeft <= -7 && daysLeft >= -14 ? "paused" : null;
    if (!stage) continue;
    const key = `${plan.id}:${ends.getTime()}:plan:${stage}`;
    if (await alreadySent(plan.organizationId, "system.alert", key)) continue;
    await safely("plan notice", async () => {
      const text =
        stage === "ended"
          ? notificationText("planEnded", { days: Math.max(7 + daysLeft, 1) })
          : stage === "last"
            ? notificationText("planLastDay")
            : stage === "paused"
              ? notificationText("planPaused")
              : notificationText("planEnding", { days: Number(stage) });
      await notifyTeam({ organizationId: plan.organizationId, event: "system.alert", email: true, text, payload: { href: "/subscribe", url: canonicalUrl("/subscribe"), dedupeKey: key } });
      result.planNotices += 1;
    });
  }

  // Events that start on day `offset` by their own business's calendar (the query is wide enough for every zone).
  const eventsOn = async (offset: number, statuses: readonly OrderStatus[] = OPEN_STATUSES) => {
    const rows = await prisma.order.findMany({
      where: { status: { in: [...statuses] }, eventStartDate: zoneWindow(now, offset) },
      select: { id: true, organizationId: true, eventStartDate: true },
    });
    const kept = [];
    for (const row of rows) if (await isDay(zoneOf, row.organizationId, row.eventStartDate, now, offset)) kept.push(row);
    return kept;
  };

  for (const daysBefore of [2, 1]) {
    for (const { id, organizationId } of await eventsOn(daysBefore)) {
      const key = `${id}:reminder:${daysBefore}`;
      if (await alreadySent(organizationId, "event.reminder", key)) continue;
      await safely("event reminder", async () => {
        const c = await loadOrderContext(organizationId, id);
        const payload = emailPayload(c, { daysBefore, dedupeKey: key });
        await notifyCustomer({ organizationId, event: "event.reminder", email: c.customerEmail, payload });
        if (daysBefore === 1) {
          await notifyTeam({
            organizationId,
                  event: "event.reminder",
            text: notificationText("eventTomorrow", { customerName: c.customerName, orderNumber: c.orderNumber, eventAddress: c.eventAddress }),
            payload,
          });
        }
        result.eventReminders += 1;
      });
    }
  }

  // WhatsApp to each kitchen's owner, from 8 am in that kitchen's time zone: tomorrow's events (daily) and overdue payments (Mondays).
  result.kitchenWhatsApp += await sendKitchenWhatsAppDigests(now, zoneOf);

  for (const { id, organizationId } of await eventsOn(3, BILLABLE_STATUSES)) {
    const key = `${id}:due`;
    if (await alreadySent(organizationId, "payment.due", key)) continue;
    await safely("payment due", async () => {
      const c = await loadOrderContext(organizationId, id);
      if (c.balance <= 0) return;
      await notifyCustomer({ organizationId, event: "payment.due", email: c.customerEmail, payload: emailPayload(c, { dedupeKey: key }) });
      result.paymentDue += 1;
    });
  }

  // Overdue = the event's last day was yesterday (AJ, 2026-10-12), the same rule as the Overdue badge (isPaymentOverdue).
  const endedYesterdayRows = await prisma.order.findMany({
    where: { status: { in: [...BILLABLE_STATUSES] }, eventEndDate: zoneWindow(now, -1) },
    select: { id: true, organizationId: true, eventEndDate: true },
  });
  const endedYesterday = [];
  for (const row of endedYesterdayRows) if (await isDay(zoneOf, row.organizationId, row.eventEndDate, now, -1)) endedYesterday.push(row);
  for (const { id, organizationId } of endedYesterday) {
    const key = `${id}:overdue`;
    const teamKey = `${id}:overdue-team`;
    const customerDone = await alreadySent(organizationId, "payment.overdue", key);
    const teamDone = await alreadySent(organizationId, "payment.overdue_team", teamKey);
    if (customerDone && teamDone) continue;
    await safely("payment overdue", async () => {
      const c = await loadOrderContext(organizationId, id);
      if (c.balance <= 0) return;
      if (!customerDone) {
        await notifyCustomer({ organizationId, event: "payment.overdue", email: c.customerEmail, payload: emailPayload(c, { dedupeKey: key }) });
        result.paymentOverdue += 1;
      }
      // One in-app alert for the team, even when the customer has no email.
      if (!teamDone) {
        await notifyTeam({
          organizationId,
          // The people who collect the money (AJ, 2026-10-12).
          roles: ["owner", "manager", "accounts"],
          requires: "paymentDetails",
          event: "payment.overdue_team",
          text: notificationText("paymentOverdue", { customerName: c.customerName, orderNumber: c.orderNumber, balance: formatFor(await getKitchenMoney(organizationId)).money(c.balance) }),
          payload: emailPayload(c, { dedupeKey: teamKey }),
        });
      }
    });
  }

  // Event tasks: once on the day they are due and once the day after, while still open. The person it was given to
  // is told; a task with nobody, or given to floor staff (no login), goes to the whole team.
  const tasksOn = async (offset: number) => {
    const rows = await prisma.eventTask.findMany({
      where: { done: false, dueDate: zoneWindow(now, offset), event: { OR: [{ orderId: null }, { order: { status: { notIn: ["CANCELLED", "COMPLETED"] } } }] } },
      select: { id: true, organizationId: true, eventId: true, title: true, dueDate: true, assignment: { select: { memberId: true } } },
    });
    const kept = [];
    for (const row of rows) if (await isDay(zoneOf, row.organizationId, row.dueDate, now, offset)) kept.push(row);
    return kept;
  };
  for (const [offset, kind] of [[0, "due"], [-1, "overdue"]] as const) {
    for (const task of await tasksOn(offset)) {
      const key = `${task.id}:${kind}`;
      if (await alreadySent(task.organizationId, `task.${kind}`, key)) continue;
      await safely(`task ${kind}`, async () => {
        const { event } = await loadEventLabel(task.organizationId, task.eventId);
        const text = notificationText(kind === "due" ? "taskDue" : "taskOverdue", { ...event, taskTitle: task.title });
        const payload = { href: `/staff/events/${task.eventId}`, eventId: task.eventId, dedupeKey: key };
        const userId = await userOfMember(task.organizationId, task.assignment?.memberId);
        if (userId) await notifyUser({ organizationId: task.organizationId, userId, event: `task.${kind}`, text, payload });
        else await notifyTeam({ organizationId: task.organizationId, event: `task.${kind}`, text, payload });
        if (kind === "due") result.taskDue += 1;
        else result.taskOverdue += 1;
      });
    }
  }

  // A visitor who started a booking on the public link and went quiet for 30 minutes: the team is told once per draft.
  const idleBefore = new Date(now.getTime() - ABANDONED_AFTER_MS);
  const drafts = await prisma.storefrontDraft.findMany({
    where: { status: "IN_PROGRESS", lastActivityAt: { lt: idleBefore, gt: new Date(now.getTime() - 7 * DAY_MS) } },
    select: { id: true, organizationId: true, customer: { select: { id: true, name: true, phone: true, email: true } } },
    take: 200,
  });
  for (const draft of drafts) {
    const key = `draft:${draft.id}`;
    if (await alreadySent(draft.organizationId, "lead.incomplete_booking", key)) continue;
    await safely("incomplete booking", async () => {
      await notifyTeam({
        organizationId: draft.organizationId,
        event: "lead.incomplete_booking",
        email: true,
        text: notificationText("leadIncomplete", { customerName: draft.customer.name }),
        payload: { href: "/abandoned-orders", url: canonicalUrl("/abandoned-orders"), customerName: draft.customer.name, phone: draft.customer.phone, email: draft.customer.email ?? undefined, dedupeKey: key },
      });
      result.incompleteBookings += 1;
    });
  }

  return result;
}
