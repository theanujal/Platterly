"use server";

import { assertEventAtMyLocationById, assertMayMoveEventTo, assertOrderAtMyLocation, myHeldLocation } from "@/modules/locations/active-location";
import { userMessage, ValidationError, type Translate } from "@/lib/errors";
import { getTranslations } from "next-intl/server";
import { requiredFieldKey } from "./_components/required-text";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission, canSee } from "@/lib/auth/require-session";
import { DEFAULT_PRICING, savedMealPrices, savedPricing, withSavedMealPrices } from "@/modules/roles/keep-pricing";
import { pickerWithoutPrices } from "@/modules/roles/redact";
import {
  createOrder,
  deleteOrder,
  getOrder,
  sendOrderWhatsApp,
  syncOrderEvent,
  type OrderInput,
  type OrderItemCatalogInput,
  type MealPlanEntryInput,
} from "@/modules/orders/order";
import { getDeletedOrder, recallOrder } from "@/modules/orders/deleted-orders";
import { setGuestNeeds } from "@/modules/allergens/guest-needs";
import { needsFromField } from "@/modules/allergens/need-state";
import { parseCustomCharges } from "@/modules/orders/custom-charges";
import { taxFromForm } from "@/modules/orders/order-tax";
import type { EventVenueInput } from "@/modules/orders/event-venues";
import { orderBlockingField, orderMissingMessage } from "@/modules/orders/required-fields";
import { ensureOrderMenuSelection } from "@/modules/menu-approvals/approval-link";
import { saveOrderWithMeals } from "@/modules/menu-approvals/menu-approval";
import { PaymentError, parseStagedPayments, recordStagedPayments } from "@/modules/payments/payment";
import { sendReceiptForPayment } from "@/modules/invoices/invoice-send";
import { changeStatusManually, ManualStatusChangeError } from "@/modules/menu-approvals/manual-status";
import { getEvent, updateEventOperations, type RequiredInventoryInput } from "@/modules/events/event";
import { listCustomers, createCustomer } from "@/modules/customers/customer";
import { getMenuPickerData, type MenuPickerData, type MenuPickerAddOn } from "@/modules/menus/menu";
import { getOrderCountsByDay } from "@/modules/orders/calendar";
import { isBackdated } from "@/modules/orders/event-date-rule";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import type { OrderStatus, OrderPaymentStatus, MealType, OrderKind, FoodType, PricingMethod, ChildPricingType, VenueType, VehicleAccessType } from "@/generated/prisma/enums";
import { numberField, stringField } from "@/lib/form-data";

export type ActionResult = { ok: true } | { ok: false; error: string };

function dateField(formData: FormData, name: string): Date | undefined {
  const raw = stringField(formData, name);
  if (raw === undefined) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

function buildMealPlanEntries(formData: FormData): MealPlanEntryInput[] {
  const dates = formData.getAll("mealDate").filter((v): v is string => typeof v === "string");
  const mealTypes = formData.getAll("mealType").filter((v): v is string => typeof v === "string");
  const prices = formData.getAll("mealPrice").filter((v): v is string => typeof v === "string");
  const menuIds = formData.getAll("mealMenuId").filter((v): v is string => typeof v === "string");
  // One JSON-encoded OrderItemCatalogInput[] per slot, aligned by index with
  // the arrays above — a slot's item count varies, so a flat parallel array
  // of scalars (like the others here) can't represent it.
  const itemsJson = formData.getAll("mealItems").filter((v): v is string => typeof v === "string");
  return dates.map((date, index) => {
    let items: OrderItemCatalogInput[] = [];
    try {
      const parsed = JSON.parse(itemsJson[index] ?? "[]");
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    return {
      date: new Date(date),
      mealType: mealTypes[index] as MealType,
      price: Number.parseFloat(prices[index] ?? "0") || undefined,
      menuId: menuIds[index] || null,
      items,
    };
  });
}

/** The per-event venues the form sent (a JSON list of { key, details }); anything malformed is ignored and the server then asks for every event's venue. */
function parseEventVenues(raw: string | undefined): EventVenueInput[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is EventVenueInput => Boolean(entry) && typeof entry.key === "string" && typeof entry.details === "object" && entry.details !== null) : [];
  } catch {
    return [];
  }
}

/** A new order needs its event type, venue location and guests; a saved one can't have them cleared (AJ, 2026-10-18). */
function assertRequiredFields(t: Translate, input: OrderInput, saved?: { eventTypeId: string | null; eventStartDate: Date; eventEndDate: Date; venue: string | null; adultCount: number | null } | null) {
  const field = orderBlockingField(input, saved);
  if (field) throw new ValidationError(orderMissingMessage(field), requiredFieldKey(field, t));
}

/** The person's translator over the whole catalog, loosely typed for keys built at run time (the action errors, Languages L2). */
const translator = async () => (await getTranslations()) as unknown as Translate;

/** A failed action's result in the person's language: our own errors by their key, anything internal as the plain fallback. */
const failure = (error: unknown, t: Translate) => ({ ok: false as const, error: userMessage(error, t("orders.errors.somethingWrong"), t) });

function buildInput(formData: FormData): OrderInput {
  const customerId = stringField(formData, "customerId");
  if (!customerId) throw new ValidationError("A Customer is required.", { key: "orders.form.errors.customerRequired" });
  const eventStartDate = dateField(formData, "eventStartDate");
  if (!eventStartDate) throw new ValidationError("A valid Event Start Date is required.", { key: "orders.errors.startDateRequired" });
  const eventEndDate = dateField(formData, "eventEndDate");
  if (!eventEndDate) throw new ValidationError("A valid Event End Date is required.", { key: "orders.errors.endDateRequired" });
  if (eventEndDate < eventStartDate) throw new ValidationError("Event End Date can't be before Start Date.", { key: "orders.errors.endBeforeStart" });

  return {
    customerId,
    eventTypeId: stringField(formData, "eventTypeId") ?? null,
    menuPreference: (stringField(formData, "menuPreference") as FoodType | undefined) ?? null,
    orderKind: (stringField(formData, "orderKind") as OrderKind | undefined) ?? "SINGLE",
    eventStartDate,
    eventEndDate,
    venue: stringField(formData, "venue"),
    eventAddress: stringField(formData, "eventAddress"),
    venueType: (stringField(formData, "venueType") as VenueType | undefined) ?? null,
    vehicleAccess: (stringField(formData, "vehicleAccess") as VehicleAccessType | undefined) ?? null,
    venueAccessInstructions: stringField(formData, "venueAccessInstructions"),
    venueDoorNumber: stringField(formData, "venueDoorNumber"),
    venueTower: stringField(formData, "venueTower"),
    venueFloor: stringField(formData, "venueFloor"),
    venueLandmark: stringField(formData, "venueLandmark"),
    venueContactName: stringField(formData, "venueContactName"),
    venueContactPhone: stringField(formData, "venueContactPhone"),
    liveCounterAvailable: formData.get("liveCounterAvailable") === "true",
    gasElectricAvailable: formData.get("gasElectricAvailable") === "true",
    deliveryInstructions: stringField(formData, "deliveryInstructions"),
    cookingInstructions: stringField(formData, "cookingInstructions"),
    adultCount: numberField(formData, "adultCount") ?? null,
    childBelow5Count: numberField(formData, "childBelow5Count") ?? null,
    child5To10Count: numberField(formData, "child5To10Count") ?? null,
    // childPricingMenuId is NOT read from the form (AJ, 2026-09-19) — no
    // separate children's-menu selector exists anymore; order.ts derives it
    // server-side from the first Meal Planning entry's own Menu when
    // pricingMethod is STANDARD.
    pricingMethod: (stringField(formData, "pricingMethod") as PricingMethod | undefined) ?? "STANDARD",
    individualChildBelow5Rate: numberField(formData, "individualChildBelow5Rate") ?? null,
    individualChildBelow5PricingType: (stringField(formData, "individualChildBelow5PricingType") as ChildPricingType | undefined) ?? null,
    individualChild5To10Rate: numberField(formData, "individualChild5To10Rate") ?? null,
    individualChild5To10PricingType: (stringField(formData, "individualChild5To10PricingType") as ChildPricingType | undefined) ?? null,
    totalParticipants: numberField(formData, "totalParticipants") ?? null,
    individualPricingEnabled: formData.get("individualPricingEnabled") === "true",
    discount: numberField(formData, "discount") ?? 0,
    transportationCost: numberField(formData, "transportationCost") ?? 0,
    otherCharges: numberField(formData, "otherCharges") ?? 0,
    discountMode: stringField(formData, "discountMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    discountRate: numberField(formData, "discountRate") ?? 0,
    otherChargesMode: stringField(formData, "otherChargesMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    otherChargesRate: numberField(formData, "otherChargesRate") ?? 0,
    transportationMode: stringField(formData, "transportationMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    transportationRate: numberField(formData, "transportationRate") ?? 0,
    customCharges: parseCustomCharges(stringField(formData, "customCharges")),
    ...taxFromForm(formData),
    ...(formData.has("venuePerEvent") ? { venuePerEvent: formData.get("venuePerEvent") === "true", eventVenues: parseEventVenues(stringField(formData, "eventVenues")) } : {}),
    advance: numberField(formData, "advance") ?? 0,
    paymentStatus: stringField(formData, "paymentStatus") as OrderPaymentStatus | undefined,
    status: stringField(formData, "status") as OrderStatus | undefined,
    notes: stringField(formData, "notes"),
    kitchenNotes: stringField(formData, "kitchenNotes"),
    staffingNotes: stringField(formData, "staffingNotes"),
    guestNeeds: formData.has("guestNeeds") ? needsFromField(String(formData.get("guestNeeds"))) : undefined,
    // The order page shows the meal plan read-only (Menu Approvals edits it), so it sends no meals; leave them as they are.
    mealPlanEntries: formData.get("mealPlanLocked") === "true" ? undefined : buildMealPlanEntries(formData),
  };
}

/** No backdated orders (AJ, 2026-09-27) — the server-side copy of order-form.tsx's own check; see modules/orders/event-date-rule.ts. */
async function assertEventDateAllowed(organizationId: string, eventStartDate: Date, unchangedFrom?: Date) {
  if (isBackdated(eventStartDate, await getTenantTimeZone(organizationId), unchangedFrom)) throw new ValidationError("Event Date can't be in the past.", { key: "orders.form.errors.dateInPast" });
}

/**
 * The payments added on the New Order page (the same Record Payment as on an existing order, held until the order exists),
 * recorded now as real payments with their receipts. Returns a message when one could not be.
 */
/**
 * Without the order-prices right (Sensitive data), nothing the form sends can set a price (AJ, 2026-10-17, D7): a new order starts on
 * the menus' own prices with no discount or extra charges, and an edit keeps the pricing the order already has. The total is still
 * worked out by the server from the catalog; it is just not shown to this person.
 */
async function withAuthorizedPricing(organizationId: string, input: OrderInput, orderId?: string): Promise<OrderInput> {
  if (await canSee("orderPrices", organizationId)) return input;
  const pricing = orderId ? await savedPricing(organizationId, orderId) : DEFAULT_PRICING;
  const saved = orderId ? await savedMealPrices(organizationId, orderId) : new Map<string, number | undefined>();
  return { ...input, ...pricing, mealPlanEntries: input.mealPlanEntries ? withSavedMealPrices(input.mealPlanEntries, saved) : undefined };
}

async function recordPaymentsFromForm(t: Translate, organizationId: string, orderId: string, formData: FormData, actorUserId: string): Promise<string | null> {
  // Payments typed on the new-order form need the payment-details right; without it nothing is recorded (the form does not show the section).
  if (!(await canSee("paymentDetails", organizationId))) return null;
  try {
    const staged = parseStagedPayments(stringField(formData, "payments"));
    const recorded = await recordStagedPayments(organizationId, orderId, staged, actorUserId);
    for (const row of recorded) if (row.sendReceipt) await sendReceiptForPayment(organizationId, row.paymentId, actorUserId);
    return null;
  } catch (error) {
    return error instanceof PaymentError ? error.message : t("orders.errors.somethingWrong");
  }
}

export async function createOrderAction(formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["create"] }, organizationId);
  const t = await translator();
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData));
    assertRequiredFields(t, input);
    await assertEventDateAllowed(organizationId, input.eventStartDate);
    // Payments are recorded below as real payments, not stored as a bare number.
    const locationId = await myHeldLocation(organizationId, session.user.id);
    const order = await createOrder(organizationId, { ...input, locationId, advance: 0, paymentStatus: "UNPAID" }, session.user.id);
    await syncOrderEvent(organizationId, order.id, session.user.id, locationId);
    await ensureOrderMenuSelection(organizationId, order.id, session.user.id);
    const paymentError = await recordPaymentsFromForm(t, organizationId, order.id, formData, session.user.id);
    if (paymentError) {
      revalidatePath("/orders");
      return { ok: false, error: t("orders.errors.paymentNotRecorded", { reason: paymentError }) };
    }
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  return { ok: true };
}

export async function createOrderAndNotifyAction(formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["create"] }, organizationId);
  const t = await translator();
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData));
    assertRequiredFields(t, input);
    await assertEventDateAllowed(organizationId, input.eventStartDate);
    const locationId = await myHeldLocation(organizationId, session.user.id);
    const order = await createOrder(organizationId, { ...input, locationId, advance: 0, paymentStatus: "UNPAID" }, session.user.id);
    await syncOrderEvent(organizationId, order.id, session.user.id, locationId);
    await ensureOrderMenuSelection(organizationId, order.id, session.user.id);
    const paymentError = await recordPaymentsFromForm(t, organizationId, order.id, formData, session.user.id);
    if (paymentError) {
      revalidatePath("/orders");
      return { ok: false, error: t("orders.errors.paymentNotRecorded", { reason: paymentError }) };
    }
    await sendOrderWhatsApp(organizationId, order.id, session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  return { ok: true };
}

export async function updateOrderAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const t = await translator();
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData), id);
    const saved = await getOrder(organizationId, id);
    assertRequiredFields(t, input, saved);
    await assertEventDateAllowed(organizationId, input.eventStartDate, saved?.eventStartDate);
    // The money is owned by the Payment summary (Record Payment); saving the order never touches it.
    await saveOrderWithMeals(organizationId, id, { ...input, advance: undefined, paymentStatus: undefined, status: undefined }, session.user.id);
    await syncOrderEvent(organizationId, id, session.user.id, await myHeldLocation(organizationId, session.user.id));
    await ensureOrderMenuSelection(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  revalidatePath(`/orders/${id}`);
  return { ok: true };
}

export async function updateOrderAndNotifyAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const t = await translator();
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData), id);
    const saved = await getOrder(organizationId, id);
    assertRequiredFields(t, input, saved);
    await assertEventDateAllowed(organizationId, input.eventStartDate, saved?.eventStartDate);
    // The money is owned by the Payment summary (Record Payment); saving the order never touches it.
    await saveOrderWithMeals(organizationId, id, { ...input, advance: undefined, paymentStatus: undefined, status: undefined }, session.user.id);
    await syncOrderEvent(organizationId, id, session.user.id, await myHeldLocation(organizationId, session.user.id));
    await ensureOrderMenuSelection(organizationId, id, session.user.id);
    await sendOrderWhatsApp(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  revalidatePath(`/orders/${id}`);
  return { ok: true };
}

/** The guests' needs of an existing order, on their own: a locked order takes them too. */
export async function setGuestNeedsAction(id: string, needs: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const t = await translator();
  try {
    await setGuestNeeds(organizationId, id, needsFromField(needs), session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath(`/orders/${id}`);
  return { ok: true };
}

export async function deleteOrderAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["delete"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, id);
  const t = await translator();
  try {
    await deleteOrder(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  revalidatePath("/orders/deleted");
  return { ok: true };
}

/** Recall on the Deleted Orders pages (#220): the same right as deleting. `eventDate` is the new first day, "YYYY-MM-DD". */
export async function recallOrderAction(id: string, eventDate: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["delete"] }, organizationId);
  const t = await translator();
  try {
    // `assertOrderAtMyLocation` cannot see a deleted order, so the person's own location is checked here.
    if (!(await getDeletedOrder(organizationId, id, await myHeldLocation(organizationId, session.user.id)))) throw new ValidationError("This order is no longer in Deleted Orders.", { key: "orders.errors.alreadyRecalled" });
    await recallOrder(organizationId, id, new Date(/^\d{4}-\d{2}-\d{2}$/.test(eventDate) ? `${eventDate}T00:00:00.000Z` : NaN), session.user.id);
  } catch (error) {
    return failure(error, t);
  }
  revalidatePath("/orders");
  revalidatePath("/orders/deleted");
  return { ok: true };
}

/**
 * The Order page's kitchen / required inventory cards
 * (AJ, 2026-09-27). They save as you change them, so this takes one field at
 * a time; the rest of an Event follows its Order (see syncOrderEvent).
 */
export async function updateEventOperationsAction(
  orderId: string,
  eventId: string,
  patch: { assignedKitchenId?: string | null; requiredInventory?: RequiredInventoryInput[] },
): Promise<{ ok: true; tax: { changed: boolean; location: string } | null } | { ok: false; error: string }> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, orderId);
  await assertEventAtMyLocationById(organizationId, session.user.id, eventId);
  await assertMayMoveEventTo(organizationId, session.user.id, patch.assignedKitchenId);
  const t = await translator();
  try {
    const event = await getEvent(organizationId, eventId);
    if (!event || event.orderId !== orderId) throw new ValidationError("Event not found.", { key: "orders.errors.eventNotFound" });
    const { tax } = await updateEventOperations(organizationId, eventId, patch, session.user.id);
    revalidatePath(`/orders/${orderId}`);
    return { ok: true, tax };
  } catch (error) {
    return failure(error, t);
  }
}

export interface CustomerSearchResult {
  id: string;
  name: string;
  phone: string;
  email: string | null;
}

/**
 * Create Order's Customer search-autocomplete (2026-09-19) — same
 * debounce-on-the-client / short-query-guard pattern as `searchOrdersAction`
 * (src/app/(app)/actions.ts), but querying Customers by name/phone directly
 * rather than Orders.
 */
export async function searchCustomersAction(query: string): Promise<CustomerSearchResult[]> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["view"] }, organizationId);
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const customers = await listCustomers(organizationId, { search: trimmed, take: 8 });
  return customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email }));
}

export type CreateCustomerForOrderResult =
  | { ok: true; customer: { id: string; name: string; phone: string } }
  | { ok: false; error: string };

/**
 * Create Order's inline "this customer doesn't exist yet" flow (2026-09-19)
 * — reuses the same `createCustomer` module function as
 * `customers/actions.ts`'s own `createCustomerAction`, but returns the
 * created row (instead of just `{ok:true}` + a `/customers` revalidate) so
 * the order form can select it immediately without a page navigation.
 */
export async function createCustomerForOrderAction(formData: FormData): Promise<CreateCustomerForOrderResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["create"] }, organizationId);
  const t = await translator();
  const name = stringField(formData, "name");
  if (!name) return { ok: false, error: t("common.customerPicker.nameRequired") };
  const phone = stringField(formData, "phone");
  if (!phone) return { ok: false, error: t("common.customerPicker.phoneRequired") };
  try {
    const customer = await createCustomer(organizationId, { name, phone, email: stringField(formData, "email") }, session.user.id);
    return { ok: true, customer: { id: customer.id, name: customer.name, phone: customer.phone } };
  } catch (error) {
    return failure(error, t);
  }
}

/**
 * Create Order redesign (2026-09-20) — the "Select Food Items" dialog's
 * data source, fetched on demand once a meal assigns a Menu rather than
 * preloading every Menu's items up front for every Order form load.
 * Item-picker parity with Order (2026-09-28) — the actual fetch now lives in
 * `getMenuPickerData` (menus/menu.ts), shared with Quotation's own
 * `getMenuForQuotationPickerAction`; these two type aliases stay so existing
 * callers of `OrderPickerData`/`OrderPickerAddOn` don't need an import-path
 * ripple.
 */
export type OrderPickerAddOn = MenuPickerAddOn;
export type OrderPickerData = MenuPickerData;

export async function getMenuForOrderPickerAction(menuId: string): Promise<OrderPickerData | null> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["view"] }, organizationId);
  const picker = await getMenuPickerData(organizationId, menuId);
  return picker && !(await canSee("orderPrices", organizationId)) ? pickerWithoutPrices(picker) : picker;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Feeds the Create Order date picker's busy-ness lines (Chunk 13 Group 13.1)
 * for whichever month the picker is showing. Same aggregation as the
 * Dashboard card and /calendar page (`getOrderCountsByDay`), so all three
 * always agree. Window is capped so a forged range can't scan the whole table.
 */
export async function getOrderCountsByDayAction(fromIso: string, toIso: string): Promise<Record<string, number>> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["view"] }, organizationId);
  if (!ISO_DAY.test(fromIso) || !ISO_DAY.test(toIso)) return {};
  const spanDays = (new Date(toIso).getTime() - new Date(fromIso).getTime()) / 86_400_000;
  if (spanDays < 0 || spanDays > 62) return {};
  return getOrderCountsByDay(organizationId, fromIso, toIso);
}

/** Sets the order's status by hand (the menu approval moves to match). A reason is required and kept in the status history. */
export async function changeOrderStatusAction(orderId: string, status: OrderStatus, reason: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ orders: ["edit"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, orderId);
  const t = await translator();
  try {
    await changeStatusManually(organizationId, { orderId, target: { kind: "ORDER", status }, reason, actorUserId: session.user.id });
  } catch (error) {
    if (error instanceof ManualStatusChangeError) return { ok: false, error: error.message };
    return failure(error, t);
  }
  revalidatePath("/orders");
  revalidatePath(`/orders/${orderId}`);
  revalidatePath("/menu-approvals");
  return { ok: true };
}
