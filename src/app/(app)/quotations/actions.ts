"use server";

import { onQuotationConverted } from "@/modules/notifications/triggers";
import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { DEFAULT_PRICING, savedQuotationMealPrices, savedQuotationPricing, withSavedMealPrices } from "@/modules/roles/keep-pricing";
import { pickerWithoutPrices } from "@/modules/roles/redact";
import {
  createQuotation,
  updateQuotation,
  deleteQuotation,
  sendQuotation,
  recallQuotation,
  markQuotationExpired,
  convertQuotationToOrder,
  type QuotationInput,
} from "@/modules/quotations/quotation";
import { isQuotationEditable, QUOTATION_LOCKED_MESSAGE } from "@/modules/quotations/quotation-lock";
import { quotationMissingField, quotationMissingMessage, type QuotationRequiredInput } from "@/modules/quotations/required-fields";
import { getTranslations } from "next-intl/server";
import { userMessage, ValidationError, type Translate } from "@/lib/errors";
import { requiredFieldKey } from "../orders/_components/required-text";
import { needsFromField } from "@/modules/allergens/need-state";
import { parseCustomCharges } from "@/modules/orders/custom-charges";
import { taxFromForm } from "@/modules/orders/order-tax";
import { syncOrderEvent, type OrderItemCatalogInput, type MealPlanEntryInput } from "@/modules/orders/order";
import { ensureOrderMenuSelection } from "@/modules/menu-approvals/approval-link";
import { getMenuPickerData, type MenuPickerData } from "@/modules/menus/menu";
import type { OrderKind, MealType, FoodType, PricingMethod, ChildPricingType } from "@/generated/prisma/enums";
import { numberField, stringField } from "@/lib/form-data";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { daysFromToday } from "@/modules/orders/event-date-rule";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** The person's translator over the whole catalog, loosely typed for keys built at run time (as orders/actions.ts). */
const translator = async () => (await getTranslations()) as unknown as Translate;

/** A failed action's message in the person's language: our own errors by their key, anything internal as "Something went wrong." */
async function failure(error: unknown): Promise<{ ok: false; error: string }> {
  const t = await translator();
  return { ok: false, error: userMessage(error, t("orders.errors.somethingWrong"), t) };
}

function dateField(formData: FormData, name: string): Date | undefined {
  const raw = stringField(formData, name);
  if (raw === undefined) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

/** Mirrors orders/actions.ts's own `buildMealPlanEntries` exactly — same field names, same per-slot JSON-encoded items. */
function buildMealPlanEntries(formData: FormData): MealPlanEntryInput[] {
  const dates = formData.getAll("mealDate").filter((v): v is string => typeof v === "string");
  const mealTypes = formData.getAll("mealType").filter((v): v is string => typeof v === "string");
  const prices = formData.getAll("mealPrice").filter((v): v is string => typeof v === "string");
  const menuIds = formData.getAll("mealMenuId").filter((v): v is string => typeof v === "string");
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

function buildInput(formData: FormData): QuotationInput {
  const customerId = stringField(formData, "customerId");
  if (!customerId) throw new ValidationError("A Customer is required.", { key: "orders.form.errors.customerRequired" });

  return {
    customerId,
    eventTypeId: stringField(formData, "eventTypeId") ?? null,
    menuPreference: (stringField(formData, "menuPreference") as FoodType | undefined) ?? null,
    orderKind: (stringField(formData, "orderKind") as OrderKind | undefined) ?? "SINGLE",
    eventStartDate: dateField(formData, "eventStartDate") ?? null,
    eventEndDate: dateField(formData, "eventEndDate") ?? null,
    venue: stringField(formData, "venue"),
    eventAddress: stringField(formData, "eventAddress"),
    adultCount: numberField(formData, "adultCount") ?? null,
    childBelow5Count: numberField(formData, "childBelow5Count") ?? null,
    child5To10Count: numberField(formData, "child5To10Count") ?? null,
    totalParticipants: numberField(formData, "totalParticipants") ?? null,
    pricingMethod: (stringField(formData, "pricingMethod") as PricingMethod | undefined) ?? "STANDARD",
    individualChildBelow5Rate: numberField(formData, "individualChildBelow5Rate") ?? null,
    individualChildBelow5PricingType: (stringField(formData, "individualChildBelow5PricingType") as ChildPricingType | undefined) ?? null,
    individualChild5To10Rate: numberField(formData, "individualChild5To10Rate") ?? null,
    individualChild5To10PricingType: (stringField(formData, "individualChild5To10PricingType") as ChildPricingType | undefined) ?? null,
    individualPricingEnabled: formData.get("individualPricingEnabled") === "true",
    validUntil: dateField(formData, "validUntil") ?? null,
    terms: stringField(formData, "terms"),
    notes: stringField(formData, "notes"),
    guestNeeds: formData.has("guestNeeds") ? needsFromField(String(formData.get("guestNeeds"))) : undefined,
    discount: numberField(formData, "discount") ?? 0,
    discountMode: stringField(formData, "discountMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    discountRate: numberField(formData, "discountRate") ?? 0,
    transportationCost: numberField(formData, "transportationCost") ?? 0,
    transportationMode: stringField(formData, "transportationMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    transportationRate: numberField(formData, "transportationRate") ?? 0,
    otherCharges: numberField(formData, "otherCharges") ?? 0,
    otherChargesMode: stringField(formData, "otherChargesMode") === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
    otherChargesRate: numberField(formData, "otherChargesRate") ?? 0,
    customCharges: parseCustomCharges(stringField(formData, "customCharges")),
    ...taxFromForm(formData),
    mealPlanEntries: buildMealPlanEntries(formData),
  };
}

/** Item-picker parity with Order (2026-09-28) — same shared `getMenuPickerData` as orders/actions.ts's `getMenuForOrderPickerAction`, gated on the `quotations` resource instead of `orders`. */
export async function getMenuForQuotationPickerAction(menuId: string): Promise<MenuPickerData | null> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["view"] }, organizationId);
  const picker = await getMenuPickerData(organizationId, menuId);
  return picker && !(await canSee("orderPrices", organizationId)) ? pickerWithoutPrices(picker) : picker;
}

// Same rule as Create Order's own (orders/actions.ts) — applied consistently
// "wherever event dates are entered" (AJ, 2026-09-19). Reuses the `orders`
// resource's bypass_date_restriction permission rather than adding a
// duplicate `quotations` one, since it's the same underlying business rule.
// Skipped entirely when no event date is set yet — unlike Order, a
// Quotation's event date is optional (early-stage sales artifact).
const MIN_DAYS_BEFORE_EVENT = 2;

async function assertEventDateAllowed(organizationId: string, eventStartDate: Date | null | undefined) {
  if (!eventStartDate) return;
  // Counted from the kitchen's today, not the server's (the same day rule as orders, #159).
  if (daysFromToday(eventStartDate, await getTenantTimeZone(organizationId)) >= MIN_DAYS_BEFORE_EVENT) return;
  const canBypass = await hasPermission({ orders: ["bypass_date_restriction"] }, organizationId);
  if (!canBypass) {
    throw new ValidationError(`Quotations can't normally be created or edited for an event less than ${MIN_DAYS_BEFORE_EVENT} days away. Ask an Owner.`, { key: "quotations.form.errors.tooSoon", params: { days: MIN_DAYS_BEFORE_EVENT } });
  }
}

/** A quotation can't be saved, sent or converted without its event type, event date, venue location and guests (AJ, 2026-10-18). */
function assertQuotationComplete(input: QuotationRequiredInput, t: Translate) {
  const missing = quotationMissingField(input);
  if (missing) throw new ValidationError(quotationMissingMessage(missing), requiredFieldKey(missing, t));
}

async function assertStoredQuotationComplete(organizationId: string, id: string, t: Translate) {
  const stored = await prisma.quotation.findFirst({ where: { id, organizationId }, select: { eventTypeId: true, eventStartDate: true, eventEndDate: true, venue: true, adultCount: true } });
  if (stored) assertQuotationComplete(stored, t);
}

/** Without the order-prices right, a submitted price never sets one: a new quotation starts on the menus' own prices, an edit keeps the pricing it has (AJ, 2026-10-17, D7). */
async function withAuthorizedPricing(organizationId: string, input: QuotationInput, quotationId?: string): Promise<QuotationInput> {
  if (await canSee("orderPrices", organizationId)) return input;
  const pricing = quotationId ? await savedQuotationPricing(organizationId, quotationId) : DEFAULT_PRICING;
  const saved = quotationId ? await savedQuotationMealPrices(organizationId, quotationId) : new Map<string, number | undefined>();
  return { ...input, ...pricing, mealPlanEntries: input.mealPlanEntries ? withSavedMealPrices(input.mealPlanEntries, saved) : undefined };
}

export async function createQuotationAction(formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["create"] }, organizationId);
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData));
    assertQuotationComplete(input, await translator());
    await assertEventDateAllowed(organizationId, input.eventStartDate);
    await createQuotation(organizationId, input, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/quotations");
  return { ok: true };
}

export async function updateQuotationAction(id: string, formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"] }, organizationId);
  try {
    const input = await withAuthorizedPricing(organizationId, buildInput(formData), id);
    // A sent quotation is locked: what the customer sees is what is on file. Recall it to edit.
    const stored = await prisma.quotation.findFirst({ where: { id, organizationId }, select: { status: true } });
    if (stored && !isQuotationEditable(stored.status)) throw new ValidationError(QUOTATION_LOCKED_MESSAGE, { key: "quotations.errors.locked" });
    assertQuotationComplete(input, await translator());
    await assertEventDateAllowed(organizationId, input.eventStartDate);
    await updateQuotation(organizationId, id, input, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

export async function deleteQuotationAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["delete"] }, organizationId);
  try {
    await deleteQuotation(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/quotations");
  return { ok: true };
}

export async function sendQuotationAction(id: string): Promise<ActionResult & { notice?: string }> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"] }, organizationId);
  let notice: string;
  try {
    const t = await translator();
    await assertStoredQuotationComplete(organizationId, id, t);
    const sent = await sendQuotation(organizationId, id, session.user.id);
    notice = sent.emailed
      ? t("quotations.actions.sentNotice.emailed", { email: sent.customerEmail ?? "" })
      : sent.customerEmail
        ? t("quotations.actions.sentNotice.switchedOff")
        : t("quotations.actions.sentNotice.noEmail");
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/quotations/${id}`);
  return { ok: true, notice };
}

export async function recallQuotationAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"] }, organizationId);
  try {
    await recallQuotation(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath("/quotations");
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

export async function markQuotationExpiredAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"] }, organizationId);
  try {
    await markQuotationExpired(organizationId, id, session.user.id);
  } catch (error) {
    return failure(error);
  }
  revalidatePath(`/quotations/${id}`);
  return { ok: true };
}

export async function convertQuotationToOrderAction(id: string): Promise<ActionResult & { orderId?: string }> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["edit"], orders: ["create"] }, organizationId);
  try {
    await assertStoredQuotationComplete(organizationId, id, await translator());
    const order = await convertQuotationToOrder(organizationId, id, session.user.id);
    await syncOrderEvent(organizationId, order.id, session.user.id);
    await ensureOrderMenuSelection(organizationId, order.id, session.user.id);
    // The customer accepted the quotation: thank them and give them the order number.
    await onQuotationConverted(organizationId, order.id);
    revalidatePath(`/quotations/${id}`);
    revalidatePath("/orders");
    return { ok: true, orderId: order.id };
  } catch (error) {
    return failure(error);
  }
}
