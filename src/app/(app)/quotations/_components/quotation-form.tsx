"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { CalendarDays, ClipboardList, FileText, Info, MapPin, Plus, Tag, Trash2, User, Users, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconInput } from "@/components/ui/icon-input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { GuestNeedsFields } from "@/components/allergens/guest-needs-fields";
import { useAllergens } from "@/lib/allergens/use-allergens";
import { needsField, type NeedRow } from "@/modules/allergens/need-state";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  MenuPlanningSection,
  MEAL_TYPES,
  type MealSelection,
  type MenuOption,
  type MealTypeValue,
} from "@/components/catalog/menu-planning-section";
import { CustomerCombobox, type SelectedCustomer } from "@/components/customers/customer-combobox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { cn } from "cn";
import { FormSection, SummaryCard, SummaryRow } from "../../orders/_components/order-form-parts";
import { FormTabs, type FormTab } from "../../orders/_components/form-tabs";
import { computeChildrenCharge, computeIndividualChildrenCharge, deriveStandardChildPricingMenuId, priceMeals, type ChildPricingType } from "@/modules/orders/meal-pricing";
import { customChargeInput, daysUntilPreview, enumerateDates, startsInPreview } from "@/components/orders/form-helpers";
import { useKitchenToday } from "@/lib/time/use-kitchen-today";
import { useMoney } from "@/lib/money/use-money";
import { reviewTotals } from "@/modules/menu-approvals/review-totals";
import { taxLabel } from "@platterly/contract/tax";
import { typedTaxLines, type OrderTaxSetup, type TaxRow } from "@/modules/orders/order-tax";
import { OrderTaxFields } from "@/app/(app)/orders/_components/order-tax-fields";
import { quotationMissingField } from "@/modules/quotations/required-fields";
import { formatDateRange } from "@/modules/orders/order-card";
import { requiredFieldMessage } from "../../orders/_components/required-text";
import { formatQuotationDay } from "../quotation-format";
import { MAX_CUSTOM_CHARGES, parseCustomCharges } from "@/modules/orders/custom-charges";
import { IconTip } from "@/components/ui/icon-tip";
import { QuotationMenuNotices } from "./quotation-menu-notices";
import { QuotationLockBanner } from "./quotation-lock-banner";
import { isQuotationEditable } from "@/modules/quotations/quotation-lock";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { TONE_SURFACE, TONE_TEXT } from "../../orders/_components/order-display";
import { getOrderCountsByDayAction, searchCustomersAction, createCustomerForOrderAction } from "../../orders/actions";
import { getMenuForQuotationPickerAction, type ActionResult } from "../actions";

/**
 * Item-picker parity with Order (2026-09-28) — this form mirrors
 * order-form.tsx's layout, state machinery and Menu Planning flow closely
 * (same guest counts, veg/non-veg preference, Single/Multi grouping, the
 * shared Event Dates sidebar + food-item-selection drawer, 2026-09-29).
 * Deliberately different from Order: no structured venue/delivery block
 * (Quotation keeps only its existing plain Venue/Event Address fields), no
 * Payment Details card (Quotation has no payment concept — status lives in
 * QuotationStatusActions on the detail page), and the softer
 * <2-days-before-event rule this form already had (kept as-is, not replaced
 * with Order's harder no-backdating rule).
 */

// Mirrors actions.ts's own MIN_DAYS_BEFORE_EVENT/daysUntil/assertEventDateAllowed
// exactly — applied consistently "wherever event dates are entered" (AJ,
// 2026-09-19), same rule as Create Order's own. A Quotation's event date is
// optional, so this is a no-op until one is actually set.
const MIN_DAYS_BEFORE_EVENT = 2;

type Translate = (key: string, values?: Record<string, string | number>) => string;

/**
 * Why the form can't be saved yet, in the person's language, or null: the checks Save runs before it calls the server, first failure wins.
 * `t` reads the whole catalog. A meal's date stays as stored (YYYY-MM-DD), as it always read.
 */
export function quotationFormError(
  values: QuotationFormValues,
  ctx: { isNew: boolean; tooSoon: boolean; canBypass: boolean; days: number },
  t: Translate,
): string | null {
  if (!values.customerId) return t("orders.form.errors.customerRequired");
  // The same four a quotation can never go without (the server checks them too).
  const missing = quotationMissingField({ eventTypeId: values.eventTypeId, eventStartDate: values.eventStartDate, eventEndDate: values.eventEndDate, venue: values.venue, adultCount: values.adultCount });
  if (missing) return requiredFieldMessage(missing, t);
  if (ctx.tooSoon && !ctx.canBypass) return t("quotations.form.errors.tooSoon", { days: MIN_DAYS_BEFORE_EVENT });
  // Only for a new quotation: older ones saved without a preference stay editable.
  if (ctx.isNew && values.mealPlanEntries.length > 0 && !values.menuPreference) return t("quotations.form.errors.menuPreference");
  const emptyMeal = values.mealPlanEntries.find((e) => e.menuId && !e.items.some((i) => i.itemType === "MENU_ITEM"));
  if (!emptyMeal) return null;
  const meal = MEAL_TYPES.some((m) => m.value === emptyMeal.mealType) ? t(`mealType.${emptyMeal.mealType}`) : t("quotations.form.errors.aMeal");
  return ctx.days > 1 ? t("quotations.form.errors.emptyMealOn", { meal, date: emptyMeal.date }) : t("quotations.form.errors.emptyMeal", { meal });
}

export interface QuotationFormValues {
  customerId: string;
  eventTypeId: string;
  /** "VEGETARIAN" | "NON_VEGETARIAN" | "" (no preference), as on Order's own form. */
  menuPreference: string;
  /** SINGLE renders Meal Planning as one continuous event; MULTI groups the same per-day data into "Event 1/Event 2…" blocks. */
  orderKind: string;
  eventStartDate: string;
  eventEndDate: string;
  venue: string;
  eventAddress: string;
  adultCount: string;
  childBelow5Count: string;
  child5To10Count: string;
  totalParticipants: string;
  /** Quotation-level, all Order Kinds — Standard reuses the first assigned meal's own Menu's child rates; Individual overrides with the two rates+types below. */
  pricingMethod: string;
  individualChildBelow5Rate: string;
  individualChildBelow5PricingType: string;
  individualChild5To10Rate: string;
  individualChild5To10PricingType: string;
  individualPricingEnabled: boolean;
  validUntil: string;
  terms: string;
  notes: string;
  /** Allergies and diets, as numbers of guests (W6b). */
  guestNeeds: NeedRow[];
  /** Discount, Transportation and Extra / Service Cost: a rupee amount, or (mode PERCENTAGE) a percentage of the subtotal. Either way the typed number lives in the field. */
  discount: string;
  discountMode: "FIXED" | "PERCENTAGE";
  transportationCost: string;
  transportationMode: "FIXED" | "PERCENTAGE";
  otherCharges: string;
  otherChargesMode: "FIXED" | "PERCENTAGE";
  /** Team-added label + amount lines (amount typed as text, like the other money fields). */
  customCharges: { label: string; amount: string; mode: "FIXED" | "PERCENTAGE" }[];
  /** Tax added on top (W6); `taxOff` keeps the rates but charges none. */
  tax: TaxRow[];
  taxOff: boolean;
  mealPlanEntries: MealSelection[];
}

export const EMPTY_QUOTATION_VALUES: QuotationFormValues = {
  customerId: "",
  eventTypeId: "",
  menuPreference: "",
  orderKind: "SINGLE",
  eventStartDate: "",
  eventEndDate: "",
  venue: "",
  eventAddress: "",
  adultCount: "",
  childBelow5Count: "",
  child5To10Count: "",
  totalParticipants: "",
  pricingMethod: "STANDARD",
  individualChildBelow5Rate: "",
  individualChildBelow5PricingType: "FIXED",
  individualChild5To10Rate: "",
  individualChild5To10PricingType: "FIXED",
  individualPricingEnabled: false,
  validUntil: "",
  terms: "",
  notes: "",
  guestNeeds: [],
  discount: "0",
  discountMode: "FIXED",
  transportationCost: "0",
  transportationMode: "FIXED",
  otherCharges: "0",
  otherChargesMode: "FIXED",
  customCharges: [],
  tax: [],
  taxOff: false,
  mealPlanEntries: [],
};

interface QuotationFormProps {
  initialValues?: Partial<QuotationFormValues>;
  /** The quotation's stage and the customer's last message, for the alerts on the Build Menu tab. A new quotation has neither. */
  status?: QuotationStatus;
  customerMessage?: string | null;
  /** The saved quotation's id (not on the create page): the lock notice recalls it. */
  quotationId?: string;
  customers: { id: string; name: string; phone: string }[];
  eventTypes: { id: string; name: string }[];
  menus: MenuOption[];
  header: React.ReactNode;
  headerActions?: React.ReactNode;
  beforeContent?: React.ReactNode;
  afterContent?: React.ReactNode;
  cancelHref?: string;
  /** Owner — lets the <2-days-before-event validation below be overridden instead of blocking submission. */
  canBypassDateRestriction: boolean;
  /** Whether the viewer may see prices (Sensitive data: orderPrices). When false the server sent none; the Pricing tab and totals are not drawn and the server keeps the saved pricing. */
  showPrices?: boolean;
  /** How this kitchen charges tax. Left out for a person without the order-prices right: the server then keeps the saved tax. */
  tax?: OrderTaxSetup;
  onSubmit: (formData: FormData) => Promise<ActionResult>;
  onSuccess: () => void;
  submitLabel: string;
}

export function QuotationForm({
  initialValues,
  status,
  customerMessage,
  quotationId,
  customers,
  eventTypes,
  menus,
  header,
  headerActions,
  beforeContent,
  afterContent,
  cancelHref = "/quotations",
  canBypassDateRestriction,
  showPrices = true,
  tax,
  onSubmit,
  onSuccess,
  submitLabel,
}: QuotationFormProps) {
  const offeredAllergens = useAllergens();
  const [values, setValues] = useState<QuotationFormValues>({
    ...EMPTY_QUOTATION_VALUES,
    tax: tax?.defaults ?? [],
    ...initialValues,
  });
  // The words the order form already has come from orders.form (Sharath, 2026-12-15, decision 1); the quotation's own from quotations.form.
  const t = useTranslations("orders.form");
  const tq = useTranslations("quotations.form");
  const tAll = useTranslations();
  const tCommon = useTranslations("common");
  const tKind = useTranslations("orderKind");
  const tMeal = useTranslations("mealType");
  const tCountdown = useTranslations("orders.card.countdown");
  const locale = useLocale() as Locale;
  const { money, symbol } = useMoney();
  const todayIso = useKitchenToday();
  const tf = (key: string) => t(`fields.${key}` as never);
  const notSet = t("notSet");
  const mealName = (mealType: string) => (MEAL_TYPES.some((m) => m.value === mealType) ? tMeal(mealType as never) : mealType);
  // Edit mode's already-selected Customer, found once from the full list
  // passed down — CustomerCombobox only needs this single row to seed its
  // display text; it does its own server-side search for anything else.
  const initialSelectedCustomer: SelectedCustomer | null = initialValues?.customerId
    ? (customers.find((c) => c.id === initialValues.customerId) ?? null)
    : null;
  const [selectedCustomer, setSelectedCustomer] = useState<SelectedCustomer | null>(initialSelectedCustomer);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  // A sent quotation is locked, like an order while its menu is with the customer: only a Draft, or one sent back with Changes Requested, can be edited.
  const locked = status !== undefined && !isQuotationEditable(status);
  // Asked when a Multi Order picked by hand has one day and now one meal: is it really a Single Order?
  const [singleAsk, setSingleAsk] = useState(false);
  // Set when the form itself switched the Order Kind to Multi, so a popup can
  // say why (mirrors order-form.tsx exactly): a date range, or more than one meal type.
  const [multiNotice, setMultiNotice] = useState<"dates" | "meals" | "multiOff" | null>(null);
  // Which meal's "Select/Edit Food Items" drawer is open — lifted here (not
  // internal to MenuPlanningSection) so the "Selected Meals" summary card
  // can also open it directly for any date, not just the sidebar-focused one.
  const [foodDialogTarget, setFoodDialogTarget] = useState<{
    date: string;
    mealType: MealTypeValue;
  } | null>(null);

  // True while Multi was chosen by the form itself (not clicked), so it can flip back to Single on its own.
  const [autoSwitchedToMulti, setAutoSwitchedToMulti] = useState(false);

  function setField<K extends keyof QuotationFormValues>(key: K, value: QuotationFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function setOrderKind(kind: string) {
    setAutoSwitchedToMulti(false);
    setField("orderKind", kind);
  }

  function autoMulti(reason: "dates" | "meals") {
    setValues((prev) => (prev.orderKind === "MULTI" ? prev : { ...prev, orderKind: "MULTI" }));
    if (values.orderKind !== "MULTI") {
      setMultiNotice(reason);
      setAutoSwitchedToMulti(true);
    }
  }

  function setEventDateRange(startDate: string, endDate: string) {
    setField("eventStartDate", startDate);
    setField("eventEndDate", endDate);
    const newDays = new Set(enumerateDates(startDate, endDate));
    setField(
      "mealPlanEntries",
      values.mealPlanEntries.filter((e) => newDays.has(e.date)),
    );
    if (startDate && endDate && startDate !== endDate) autoMulti("dates");
  }

  const days = useMemo(() => enumerateDates(values.eventStartDate, values.eventEndDate), [values.eventStartDate, values.eventEndDate]);

  /** Applies a new meal plan and, if it now spans more than one meal type, makes the Quotation Multi. Passed straight into MenuPlanningSection as its onChange. */
  function setMealPlan(entries: MealSelection[]) {
    setField("mealPlanEntries", entries);
    if (new Set(entries.map((e) => e.mealType)).size > 1) autoMulti("meals");
    // A Multi Order chosen by hand, one event day, and now exactly one meal: that is a Single Order, so ask.
    if (values.orderKind === "MULTI" && !autoSwitchedToMulti && days.length <= 1 && entries.length === 1 && values.mealPlanEntries.length !== 1) setSingleAsk(true);
  }

  // One pricing rule everywhere (meal-pricing.ts): a meal costs its Menu's price x guests; only Extra dishes and add-ons move the price.
  // Per-guest Extras and add-ons count adults only, like the Menu price (menuGuestCount in meal-pricing.ts); children have their own charges.
  const guestsForPricing = Number(values.adultCount) || 0;
  const pricedMeals = priceMeals(
    values.mealPlanEntries.map((e) => ({
      price: e.price.trim() === "" ? null : Number.parseFloat(e.price) || 0,
      menuPricePerPlate: menus.find((m) => m.id === e.menuId)?.price ?? null,
      items: e.items.map((item) => ({
        itemType: item.itemType,
        unitPrice: item.unitPrice,
        quantity: item.perGuest ? Math.max(guestsForPricing, 1) : 1,
        isExtra: item.itemType === "MENU_ITEM" && item.perGuest,
      })),
    })),
    values.individualPricingEnabled,
    Number(values.adultCount) || 0,
  );
  const mealItemsSubtotal = pricedMeals.extrasAmount;
  const mealsSubtotal = pricedMeals.menuAmount;
  const childPricingMenuId = deriveStandardChildPricingMenuId(values.mealPlanEntries) ?? "";
  const childPricingMenu = menus.find((m) => m.id === childPricingMenuId);
  // Same rule as the server (usesIndividualChildRates): the Individual Pricing switch with a typed child price, or the method.
  const individualChildRates =
    values.pricingMethod === "INDIVIDUAL" ||
    (values.individualPricingEnabled && ((Number.parseFloat(values.individualChildBelow5Rate) || 0) > 0 || (Number.parseFloat(values.individualChild5To10Rate) || 0) > 0));
  const childrenCharge =
    individualChildRates
      ? computeIndividualChildrenCharge(
          { individualChildBelow5Rate: Number.parseFloat(values.individualChildBelow5Rate) || 0, individualChildBelow5PricingType: values.individualChildBelow5PricingType as ChildPricingType, individualChild5To10Rate: Number.parseFloat(values.individualChild5To10Rate) || 0, individualChild5To10PricingType: values.individualChild5To10PricingType as ChildPricingType },
          childPricingMenu?.price ?? 0,
          Number(values.childBelow5Count) || 0,
          Number(values.child5To10Count) || 0,
        )
      : computeChildrenCharge(childPricingMenu ? { ...childPricingMenu, pricePerPlate: childPricingMenu.price } : null, Number(values.childBelow5Count) || 0, Number(values.child5To10Count) || 0);
  const pricedMealsAmount = mealItemsSubtotal + mealsSubtotal; // children are added in reviewTotals
  const eventDaysUntil = daysUntilPreview(values.eventStartDate, todayIso);
  const eventDateRestricted = eventDaysUntil !== null && eventDaysUntil < MIN_DAYS_BEFORE_EVENT;
  const distinctMealTypes = new Set(values.mealPlanEntries.map((e) => e.mealType)).size;
  const multiRequired = days.length > 1 || distinctMealTypes > 1;
  // Back to one date and one meal type: undo the automatic switch (AJ, 2026-09-30). A Multi the user picked by hand stays.
  if (autoSwitchedToMulti && !multiRequired) {
    setAutoSwitchedToMulti(false);
    if (values.orderKind === "MULTI") {
      setField("orderKind", "SINGLE");
      // Say so, as an order does: removing a meal or a date took it back to one date and one meal type.
      setMultiNotice("multiOff");
    }
  }
  const individualOn = values.individualPricingEnabled || values.pricingMethod === "INDIVIDUAL";
  const guestsComputed = guestsForPricing;
  const typedTax = typedTaxLines(values.tax, tax?.india ?? false);
  // The server's own formula (recalculateQuotationTotals): a percentage field holds the rate, a fixed one the rupees.
  const num = (text: string) => Number.parseFloat(text) || 0;
  const { discount: discountNum, otherCharges: otherChargesNum, transportationCost: transportationCostNum, customCharges: customChargeLines, taxLines, total } = reviewTotals(pricedMealsAmount, {
    childrenCharge,
    discount: num(values.discount),
    discountMode: values.discountMode,
    discountRate: num(values.discount),
    otherCharges: num(values.otherCharges),
    otherChargesMode: values.otherChargesMode,
    otherChargesRate: num(values.otherCharges),
    transportationCost: num(values.transportationCost),
    transportationMode: values.transportationMode,
    transportationRate: num(values.transportationCost),
    customChargeLines: parseCustomCharges(values.customCharges.map(customChargeInput)),
    tax: tax?.extra && !values.taxOff ? typedTax : [],
  });

  function buildFormData(): FormData {
    const formData = new FormData();
    formData.set("customerId", values.customerId);
    formData.set("eventTypeId", values.eventTypeId);
    formData.set("menuPreference", values.menuPreference);
    formData.set("orderKind", values.orderKind);
    formData.set("eventStartDate", values.eventStartDate);
    formData.set("eventEndDate", values.eventEndDate);
    formData.set("venue", values.venue);
    formData.set("eventAddress", values.eventAddress);
    formData.set("adultCount", values.adultCount);
    formData.set("childBelow5Count", values.childBelow5Count);
    formData.set("child5To10Count", values.child5To10Count);
    formData.set("totalParticipants", String(guestsComputed));
    formData.set("pricingMethod", values.pricingMethod);
    formData.set("individualChildBelow5Rate", values.individualChildBelow5Rate);
    formData.set("individualChildBelow5PricingType", values.individualChildBelow5PricingType);
    formData.set("individualChild5To10Rate", values.individualChild5To10Rate);
    formData.set("individualChild5To10PricingType", values.individualChild5To10PricingType);
    formData.set("individualPricingEnabled", String(values.individualPricingEnabled));
    formData.set("validUntil", values.validUntil);
    formData.set("terms", values.terms);
    formData.set("notes", values.notes);
    if (offeredAllergens) formData.set("guestNeeds", needsField(values.guestNeeds));
    formData.set("discount", String(discountNum));
    formData.set("discountMode", values.discountMode);
    formData.set("discountRate", values.discountMode === "PERCENTAGE" ? values.discount || "0" : "0");
    formData.set("transportationCost", String(transportationCostNum));
    formData.set("transportationMode", values.transportationMode);
    formData.set("transportationRate", values.transportationMode === "PERCENTAGE" ? values.transportationCost || "0" : "0");
    formData.set("otherCharges", String(otherChargesNum));
    formData.set("otherChargesMode", values.otherChargesMode);
    formData.set("otherChargesRate", values.otherChargesMode === "PERCENTAGE" ? values.otherCharges || "0" : "0");
    formData.set("customCharges", JSON.stringify(values.customCharges.map((c, i) => ({ ...customChargeInput(c), amount: customChargeLines[i]?.amount ?? 0 }))));
    if (tax) {
      formData.set("tax", JSON.stringify(typedTax));
      formData.set("taxOff", String(values.taxOff));
    }
    for (const entry of values.mealPlanEntries) {
      formData.append("mealDate", entry.date);
      formData.append("mealType", entry.mealType);
      formData.append("mealPrice", entry.price || "0");
      formData.append("mealMenuId", entry.menuId || "");
      formData.append(
        "mealItems",
        JSON.stringify(
          entry.items.map((i) => ({
            itemType: i.itemType,
            catalogId: i.catalogId,
            quantity: i.perGuest ? Math.max(guestsForPricing, 1) : 1,
            isExtra: i.itemType === "MENU_ITEM" && i.perGuest,
          })),
        ),
      );
    }
    return formData;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const invalid = quotationFormError(values, { isNew: !initialValues, tooSoon: eventDateRestricted, canBypass: canBypassDateRestriction, days: days.length }, tAll as unknown as Translate);
    if (invalid) {
      setError(invalid);
      return;
    }
    setPending(true);

    const result = await onSubmit(buildFormData());
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSuccess();
  }

  // startsInPreview's tone and timing, its words from the Orders card's countdown (the same English).
  const countdown = (d: number | null) => {
    const preview = startsInPreview(d);
    return preview && { tone: preview.tone, caption: tCountdown(d === 0 ? "event" : "startsIn"), label: d === 0 ? tCountdown("today") : tCountdown("days", { count: d ?? 0 }) };
  };
  const startsIn = countdown(eventDaysUntil);
  // How long the quotation stays valid, in the same chip style as the event's countdown.
  const validIn = countdown(daysUntilPreview(values.validUntil, todayIso));
  const totalGuests = String(guestsComputed);
  const orderKindOptions = [
    { value: "SINGLE", label: tKind("SINGLE"), hint: tKind("hint.SINGLE") },
    { value: "MULTI", label: tKind("MULTI"), hint: tKind("hint.MULTI") },
  ] as const;
  const formatDay = (iso: string, opts: Intl.DateTimeFormatOptions) => formatQuotationDay(iso, locale, opts);
  const eventDateText =
    values.eventStartDate && values.eventEndDate
      ? values.eventStartDate === values.eventEndDate
        ? formatDay(values.eventStartDate, {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : locale === "en"
          ? `${formatDay(values.eventStartDate, { day: "numeric", month: "short" })} – ${formatDay(values.eventEndDate, { day: "numeric", month: "short", year: "numeric" })}`
          : formatDateRange(new Date(`${values.eventStartDate}T00:00:00`), new Date(`${values.eventEndDate}T00:00:00`), locale)
      : notSet;
  const eventTypeName = eventTypes.find((t) => t.id === values.eventTypeId)?.name;

  function setIndividualPricing(on: boolean) {
    setValues((prev) => ({
      ...prev,
      individualPricingEnabled: on,
      pricingMethod: on ? "INDIVIDUAL" : "STANDARD",
    }));
  }


  const isMulti = values.orderKind === "MULTI";

  const customerSection = (
    <FormSection icon={User} title={t("sections.customer.title")} description={tq("customerDescription")}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="quote-customer" required>
          {tf("customer")}
        </Label>
        <CustomerCombobox
          id="quote-customer"
          initialCustomer={initialSelectedCustomer}
          onSelect={(customer) => {
            setField("customerId", customer.id);
            setSelectedCustomer(customer);
          }}
          onClear={() => {
            setField("customerId", "");
            setSelectedCustomer(null);
          }}
          onSearch={searchCustomersAction}
          onCreate={createCustomerForOrderAction}
        />
        {customers.length === 0 && (
          <Link href="/customers" className="text-xs text-primary hover:underline">
            {tq("noCustomers")}
          </Link>
        )}
      </div>
      <div className="grid grid-cols-1 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-customer-email">{tf("email")}</Label>
          <Input id="quote-customer-email" readOnly tabIndex={-1} className="bg-muted" value={selectedCustomer?.email ?? ""} placeholder={t("filledFromCustomer")} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-customer-phone">{tf("phone")}</Label>
          <PhoneInput id="quote-customer-phone" disabled value={selectedCustomer?.phone ?? ""} onChange={() => {}} />
        </div>
      </div>
    </FormSection>
  );

  const eventSection = (
    <FormSection icon={CalendarDays} title={t("sections.event.title")} description={t("sections.event.description")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2 sm:col-span-2" role="group" aria-label={tf("orderType")}>
          <Label>{tf("orderType")}</Label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {orderKindOptions.map((option) => {
              const selected = values.orderKind === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setOrderKind(option.value)}
                  disabled={option.value === "SINGLE" && multiRequired}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
                    selected ? "border-primary bg-accent/40" : "border-input hover:bg-muted",
                  )}
                >
                  <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full border", selected ? "border-primary" : "border-input")}>
                    {selected && <span className="size-2.5 rounded-full bg-primary" />}
                  </span>
                  <span className="flex flex-col">
                    <span className="text-sm font-semibold">{option.label}</span>
                    <span className="text-xs text-muted-foreground">{option.hint}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {multiRequired && <p className="text-xs text-muted-foreground">{tq("staysMulti")}</p>}
        </div>

        <div className={cn("flex flex-col gap-1.5", isMulti && "sm:col-span-2")}>
          <Label htmlFor="quote-event-type" required>
            {tf("eventType")}
          </Label>
          <Select items={Object.fromEntries(eventTypes.map((t) => [t.id, t.name]))} value={values.eventTypeId} onValueChange={(v) => setField("eventTypeId", v ?? values.eventTypeId)}>
            <SelectTrigger id="quote-event-type" className="w-full">
              <SelectValue placeholder={notSet} />
            </SelectTrigger>
            <SelectContent>
              {eventTypes.map((type) => (
                <SelectItem key={type.id} value={type.id}>
                  {type.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className={cn("flex flex-col gap-1.5", isMulti && "sm:col-span-2")}>
          <Label htmlFor={isMulti ? "quote-event-start" : "quote-event-date"} required>
            {isMulti ? tf("eventDates") : tf("eventDate")}
          </Label>
          <div className="flex items-stretch gap-2">
            {isMulti ? (
              <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">{tf("eventStart")}</span>
                  <DateRangePicker
                    single
                    id="quote-event-start"
                    ariaLabel={tf("eventStart")}
                    startDate={values.eventStartDate}
                    endDate={values.eventStartDate}
                    onChange={(start) => setEventDateRange(start, values.eventEndDate && values.eventEndDate >= start ? values.eventEndDate : start)}
                    loadOrderCounts={getOrderCountsByDayAction}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground">{tf("eventEnd")}</span>
                  <DateRangePicker
                    single
                    id="quote-event-end"
                    ariaLabel={tf("eventEnd")}
                    startDate={values.eventEndDate}
                    endDate={values.eventEndDate}
                    onChange={(end) => setEventDateRange(values.eventStartDate || end, end)}
                    minDate={values.eventStartDate || undefined}
                    loadOrderCounts={getOrderCountsByDayAction}
                  />
                </div>
              </div>
            ) : (
              <div className="min-w-0 flex-1">
                <DateRangePicker single id="quote-event-date" startDate={values.eventStartDate} endDate={values.eventStartDate} onChange={(day) => setEventDateRange(day, day)} loadOrderCounts={getOrderCountsByDayAction} />
              </div>
            )}
            {startsIn && (
              <div className={cn("flex shrink-0 flex-col justify-center rounded-lg px-3 text-xs leading-tight", TONE_SURFACE[startsIn.tone])}>
                <span>{startsIn.caption}</span>
                <span className="text-sm font-semibold">{startsIn.label}</span>
              </div>
            )}
          </div>
          {eventDateRestricted && (
            <p className={`text-xs ${canBypassDateRestriction ? "text-warning" : "text-destructive"}`} role={canBypassDateRestriction ? undefined : "alert"}>
              {canBypassDateRestriction ? tq("tooSoonOwner", { days: MIN_DAYS_BEFORE_EVENT }) : tq("errors.tooSoon", { days: MIN_DAYS_BEFORE_EVENT })}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <Label htmlFor="quote-venue" required>
            {tf("venueLocation")}
          </Label>
          <IconInput icon={MapPin} id="quote-venue" value={values.venue} onChange={(e) => setField("venue", e.target.value)} />
        </div>
      </div>
    </FormSection>
  );

  const singleAskDialog = (
    <AlertDialog open={singleAsk} onOpenChange={(open) => !open && setSingleAsk(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{tq("singleAsk.title")}</AlertDialogTitle>
          <AlertDialogDescription>{tq("singleAsk.body")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{tq("singleAsk.keep")}</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              setOrderKind("SINGLE");
              setSingleAsk(false);
            }}
          >
            {tq("singleAsk.change")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const kindDialog = (
    <AlertDialog open={multiNotice !== null} onOpenChange={(open) => !open && setMultiNotice(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{multiNotice === "multiOff" ? t("kindNotice.toSingle") : t("kindNotice.toMulti")}</AlertDialogTitle>
          <AlertDialogDescription>
            {multiNotice === "multiOff" ? t("kindNotice.multiOff") : multiNotice === "dates" ? tq("kindNotice.dates") : tq("kindNotice.meals")}{" "}
            {multiNotice === "multiOff" ? "" : t("kindNotice.kept")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction onClick={() => setMultiNotice(null)}>{t("kindNotice.gotIt")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const guestSection = (
    <FormSection icon={Users} title={t("sections.guests.title")} description={tq("guestsDescription")}>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-adults" required>{tf("adults")}</Label>
          <Input id="quote-adults" type="number" min="0" value={values.adultCount} onChange={(e) => setField("adultCount", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-child-below5">{tf("childBelow5")}</Label>
          <Input id="quote-child-below5" type="number" min="0" value={values.childBelow5Count} onChange={(e) => setField("childBelow5Count", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-child-5to10">{tf("child5To10")}</Label>
          <Input id="quote-child-5to10" type="number" min="0" value={values.child5To10Count} onChange={(e) => setField("child5To10Count", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="quote-total-guests">{tf("totalGuests")}</Label>
          <Input id="quote-total-guests" readOnly tabIndex={-1} className="bg-muted" value={String(guestsComputed)} />
        </div>
      </div>
    </FormSection>
  );

  // Days that carry meals but fall outside the event dates (the dates were changed after the menu was planned).
  const outsideDays = [...new Set(values.mealPlanEntries.map((e) => e.date))].filter((d) => !days.includes(d)).sort();
  const buildMenuTab = (
    <div className="flex flex-col gap-4" data-testid="quotation-build-menu">
      <QuotationMenuNotices
        status={status}
        customerMessage={customerMessage}
        outsideDays={outsideDays}
        noDates={days.length === 0}
        noAdults={values.mealPlanEntries.length > 0 && guestsForPricing < 1}
      />
      <MenuPlanningSection
        idPrefix="quote"
        mealSlotTestIdPrefix="quote-"
        days={days}
        mealPlanEntries={values.mealPlanEntries}
        onChange={setMealPlan}
        menus={menus}
        menuPreference={values.menuPreference}
        onMenuPreferenceChange={(v) => setField("menuPreference", v)}
        individualPricingEnabled={individualOn}
        guestsForPricing={guestsForPricing}
        loadPickerData={getMenuForQuotationPickerAction}
        foodDialogTarget={foodDialogTarget}
        onOpenFoodDialog={(date, mealType) => setFoodDialogTarget({ date, mealType })}
        onCloseFoodDialog={() => setFoodDialogTarget(null)}
        readOnly={locked}
        sectioned
        priceInPricingTab
        hidePrices={!showPrices}
        outsideDays={outsideDays}
      />
    </div>
  );

  const additionalSection = (
    <FormSection icon={ClipboardList} title={t("sections.additional.title")} description={tq("additionalDescription")}>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="col-span-full flex flex-col gap-1.5">
          <Label htmlFor="quote-valid-until">{tAll("quotations.list.columns.validUntil")}</Label>
          <div className="flex items-stretch gap-2">
            <div className="min-w-0 flex-1">
              <DateRangePicker single id="quote-valid-until" placeholder={tq("selectDate")} startDate={values.validUntil} endDate={values.validUntil} onChange={(day) => setField("validUntil", day)} minDate={todayIso} />
            </div>
            {validIn && (
              <div className={cn("flex shrink-0 flex-col justify-center rounded-lg px-3 text-xs leading-tight", TONE_SURFACE[validIn.tone])}>
                <span>{tq("validFor")}</span>
                <span className="text-sm font-semibold">{validIn.label}</span>
              </div>
            )}
          </div>
        </div>
        <div className="col-span-full flex flex-col gap-1.5">
          <Label htmlFor="quote-terms">{tq("terms")}</Label>
          <Textarea id="quote-terms" value={values.terms} onChange={(e) => setField("terms", e.target.value)} />
        </div>
        <div className="col-span-full flex flex-col gap-1.5">
          <Label htmlFor="quote-notes">{tAll("orders.expenses.columns.notes")}</Label>
          <Textarea id="quote-notes" value={values.notes} onChange={(e) => setField("notes", e.target.value)} />
        </div>
        {offeredAllergens && (
          <div className="col-span-full flex flex-col gap-1.5">
            <span className="text-sm font-medium">{tAll("allergens.needs.title")}</span>
            <GuestNeedsFields offered={offeredAllergens} rows={values.guestNeeds} onChange={(rows) => setField("guestNeeds", rows)} />
          </div>
        )}
      </div>
    </FormSection>
  );

  const summaryCard = (
    <SummaryCard icon={User} title={tq("summaryTitle")}>
      <SummaryRow icon={User} label={tf("customer")}>
        <span className="break-words">{selectedCustomer?.name ?? t("notSelected")}</span>
      </SummaryRow>
      <SummaryRow icon={Users} label={tf("orderType")}>
        {values.orderKind === "MULTI" ? tKind("MULTI") : tKind("SINGLE")}
      </SummaryRow>
      <SummaryRow icon={Tag} label={tf("eventType")}>
        {eventTypeName ?? notSet}
      </SummaryRow>
      <SummaryRow icon={CalendarDays} label={tf("eventDate")}>
        <span>{eventDateText}</span>
        {startsIn && (
          <span className={cn("text-xs", TONE_TEXT[startsIn.tone])}>
            {startsIn.caption} {startsIn.label}
          </span>
        )}
      </SummaryRow>
      <SummaryRow icon={MapPin} label={tf("venueShort")}>
        <span className="break-words">{values.venue || notSet}</span>
      </SummaryRow>
      <SummaryRow icon={Users} label={tf("guests")}>
        <span>{totalGuests}</span>
        <span className="text-xs font-normal text-muted-foreground">
          ({tAll("orders.summary.guestBreakdown", { adults: Number(values.adultCount) || 0, below5: Number(values.childBelow5Count) || 0, from5to10: Number(values.child5To10Count) || 0 })})
        </span>
      </SummaryRow>
    </SummaryCard>
  );

  /** One row per meal for the Per Plate Pricing list: what it is, its menu, the menu's per-plate price and the meal's own entry. */
  const pricedMealRows = [...values.mealPlanEntries]
    .sort((a, b) => a.date.localeCompare(b.date) || MEAL_TYPES.findIndex((m) => m.value === a.mealType) - MEAL_TYPES.findIndex((m) => m.value === b.mealType))
    .map((entry) => {
      const menu = menus.find((m) => m.id === entry.menuId);
      return {
        key: `${entry.date}|${entry.mealType}`,
        entry,
        title: `${formatDay(entry.date, { weekday: "short", day: "numeric", month: "short" })} · ${mealName(entry.mealType)}`,
        hasMenu: Boolean(menu),
        menuName: menu?.name ?? t("noMenu"),
        menuPrice: menu?.price ?? 0,
      };
    });

  /** The child-pricing menu's own rates, as words: "₹150 per plate", "Complimentary", "50% of the plate price". */
  const perPlate = (amount: number) => t("pricing.pricePerPlate", { amount: money(amount) });
  const childBelow5Rate = childPricingMenu ? (childPricingMenu.childUnder5Chargeable ? perPlate(childPricingMenu.childUnder5Price ?? 0) : t("pricing.complimentary")) : "";
  const child5To10Rate = childPricingMenu
    ? childPricingMenu.child5To10PricingType === "PERCENTAGE"
      ? t("pricing.percentOfPlate", { percent: childPricingMenu.child5To10PriceValue ?? 0 })
      : perPlate(childPricingMenu.child5To10PriceValue ?? 0)
    : "";

  /** A small (i) next to a price label, with the explanation on hover (and for a screen reader). */
  const hintIcon = (text: string) => (
    <IconTip label={text}>
      <button type="button" aria-label={text} className="inline-flex text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        <Info className="size-4" />
      </button>
    </IconTip>
  );
  /** The ₹ / % choice joined to its amount box. */
  const amountGroup = (opts: { label: string; mode: "FIXED" | "PERCENTAGE"; onMode: (mode: "FIXED" | "PERCENTAGE") => void; inputId?: string; inputLabel?: string; value: string; onValue: (value: string) => void }) => (
    <div className="flex items-center">
      <Select items={{ FIXED: symbol, PERCENTAGE: "%" }} value={opts.mode} onValueChange={(v) => opts.onMode(v === "PERCENTAGE" ? "PERCENTAGE" : "FIXED")}>
        <SelectTrigger aria-label={t("pricing.typeAria", { label: opts.label })} className="w-16 rounded-r-none border-r-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="FIXED">{symbol}</SelectItem>
          <SelectItem value="PERCENTAGE">%</SelectItem>
        </SelectContent>
      </Select>
      <Input
        id={opts.inputId}
        aria-label={opts.inputLabel}
        type="number"
        min="0"
        max={opts.mode === "PERCENTAGE" ? 100 : undefined}
        step="0.01"
        className="w-28 rounded-l-none text-right"
        value={opts.value}
        onChange={(e) => opts.onValue(e.target.value)}
      />
    </div>
  );

  const pricingEditorCard = (
  <SummaryCard icon={FileText} title={t("pricing.title")} description={t("pricing.description")}>
    <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold">{t("pricing.individual")}</p>
        <p className="text-sm text-muted-foreground">
          {individualOn ? t("pricing.individualOn") : t("pricing.individualOff")}
        </p>
      </div>
      <Switch id="quote-individual-pricing-tab" aria-label={t("pricing.individual")} checked={individualOn} onCheckedChange={setIndividualPricing} disabled={locked} />
    </div>

    <div className="flex flex-col gap-3">
      <div>
        <h3 className="text-base font-semibold">{t("pricing.perPlate")}</h3>
        <p className="text-sm text-muted-foreground">{individualOn ? t("pricing.perPlateOwn") : t("pricing.perPlateMenu")}</p>
      </div>
      {pricedMealRows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tq("noMeals")}</p>
      ) : (
        pricedMealRows.map((row) => (
          <div key={row.key} className="flex items-center justify-between gap-3 text-sm" data-testid="per-plate-row">
            <div className="min-w-0">
              <p className="font-medium">{row.title}</p>
              <p className="text-xs text-muted-foreground">{t("pricing.menuAdults", { menu: row.menuName, count: Number(values.adultCount) || 0 })}</p>
            </div>
            {individualOn ? (
              <div className="flex shrink-0 flex-col items-end gap-1">
              <div className="flex items-center gap-2">
                <div className="flex items-center">
                  <span className="flex h-10 w-12 items-center justify-center rounded-l-lg border border-r-0 border-input text-sm" aria-hidden>
                    {symbol}
                  </span>
                  <Input
                    aria-label={t("pricing.pricePerPlateAria", { meal: row.title })}
                    type="number"
                    min="0"
                    step="0.01"
                    className="w-28 rounded-l-none text-right"
                    value={row.entry.price}
                    onChange={(e) => setField("mealPlanEntries", values.mealPlanEntries.map((m) => (m.date === row.entry.date && m.mealType === row.entry.mealType ? { ...m, price: e.target.value } : m)))}
                  />
                </div>
                <span className="text-xs text-muted-foreground">{t("pricing.perPlateUnit")}</span>
              </div>
              {/* What the price was before: the menu's own price, so the team can see what they are changing. */}
              {row.hasMenu && (
                <span className="text-xs text-muted-foreground" data-testid="default-plate-price">
                  {t("pricing.menuPrice", { amount: money(row.menuPrice) })}
                </span>
              )}
              </div>
            ) : (
              <span className="shrink-0 font-medium">{money(row.menuPrice)} <span className="text-xs font-normal text-muted-foreground">{t("pricing.perPlateUnit")}</span></span>
            )}
          </div>
        ))
      )}
    </div>

    {individualOn && (
      <div className="flex flex-col gap-4">
        {/* Each meal's own price is set inline on its card in Menu Planning above, not duplicated here (AJ's reference, 2026-09-29). */}
        {(
          [
            { id: "quote-individual-below5", label: t("pricing.childBelow5Price"), hint: t("pricing.childBelow5Hint"), rate: "individualChildBelow5Rate", type: "individualChildBelow5PricingType" },
            { id: "quote-individual-5to10", label: t("pricing.child5To10Price"), hint: t("pricing.child5To10Hint"), rate: "individualChild5To10Rate", type: "individualChild5To10PricingType" },
          ] as const
        ).map((row) => (
          <div key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex items-center gap-1.5">
              <Label htmlFor={`${row.id}-rate`} className="font-normal whitespace-nowrap text-muted-foreground">
                {row.label}
              </Label>
              {hintIcon(row.hint)}
            </div>
            {amountGroup({
              label: row.label,
              mode: values[row.type] === "PERCENTAGE" ? "PERCENTAGE" : "FIXED",
              onMode: (mode) => setField(row.type, mode),
              inputId: `${row.id}-rate`,
              value: values[row.rate],
              onValue: (value) => setField(row.rate, value),
            })}
          </div>
        ))}
        {childPricingMenu && (
          <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground" data-testid="menu-child-defaults">
            <p className="font-medium text-foreground">{t("pricing.menuDefault", { menu: childPricingMenu.name })}</p>
            <p>{t("pricing.childBelow5Line", { price: childBelow5Rate })}</p>
            <p>{t("pricing.child5To10Line", { price: child5To10Rate })}</p>
          </div>
        )}
      </div>
    )}
    {!individualOn && childPricingMenu && (
      <div className="flex flex-col gap-1.5 text-sm" data-testid="menu-child-rates">
        <h3 className="text-base font-semibold">{t("pricing.children")}</h3>
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{tf("childBelow5")}</span>
          <span className="font-medium">{childBelow5Rate}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-muted-foreground">{tf("child5To10")}</span>
          <span className="font-medium">{child5To10Rate}</span>
        </div>
      </div>
    )}
    <div className="flex flex-col gap-2.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground">{t("summary.totalAmount")}</span>
        <span className="text-base font-semibold">{money(mealItemsSubtotal + mealsSubtotal)}</span>
      </div>
      {(Number(values.childBelow5Count) || 0) + (Number(values.child5To10Count) || 0) > 0 && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">{t("summary.childrenCharges")}</span>
          <span>{money(childrenCharge)}</span>
        </div>
      )}
    </div>
    {(Number(values.childBelow5Count) || 0) + (Number(values.child5To10Count) || 0) > 0 && childrenCharge === 0 && (
      <p className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-sm text-info" data-testid="children-no-rate">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>
          {childPricingMenu
            ? individualOn
              ? t("pricing.noChildRateIndividual")
              : t("pricing.noChildRateMenu", { menu: childPricingMenu.name })
            : tq("childrenFromMenu")}
        </span>
      </p>
    )}

    <div className="flex flex-col gap-4 border-t border-border pt-5">
      <div>
        <h3 className="text-base font-semibold">{t("pricing.additional")}</h3>
        <p className="text-sm text-muted-foreground">{t("pricing.additionalHelp")}</p>
      </div>
      {(
        [
          { id: "quote-transportation-cost", label: t("summary.transportation"), hint: t("pricing.transportationHint"), key: "transportationCost", modeKey: "transportationMode" },
          { id: "quote-other-charges", label: t("summary.otherCharges"), hint: t("pricing.otherChargesHint"), key: "otherCharges", modeKey: "otherChargesMode" },
          { id: "quote-discount", label: t("summary.discount"), hint: t("pricing.discountHint"), key: "discount", modeKey: "discountMode" },
        ] as const
      ).map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor={row.id} className="font-normal whitespace-nowrap text-muted-foreground">
              {row.label}
            </Label>
            {hintIcon(row.hint)}
          </div>
          {amountGroup({
            label: row.label,
            mode: values[row.modeKey],
            onMode: (mode) => setField(row.modeKey, mode),
            inputId: row.id,
            value: values[row.key],
            onValue: (value) => setField(row.key, value),
          })}
        </div>
      ))}
    </div>

    <div className="flex flex-col gap-3 border-t border-border pt-5">
      <div>
        <h3 className="text-base font-semibold">
          {t("pricing.otherCharges")} <span className="text-sm font-normal text-muted-foreground">{t("pricing.optional")}</span>
        </h3>
        <p className="text-sm text-muted-foreground">{t("pricing.otherChargesHelp")}</p>
      </div>
      {values.customCharges.map((row, index) => (
        <div key={index} className="flex flex-wrap items-center gap-2">
          <Input
            aria-label={t("pricing.chargeLabelAria", { number: index + 1 })}
            placeholder={t("pricing.chargeLabelPlaceholder")}
            maxLength={80}
            className="min-w-40 flex-1 basis-full sm:basis-0"
            value={row.label}
            onChange={(e) => setField("customCharges", values.customCharges.map((c, i) => (i === index ? { ...c, label: e.target.value } : c)))}
          />
          {amountGroup({
            label: t("pricing.charge", { number: index + 1 }),
            mode: row.mode,
            onMode: (mode) => setField("customCharges", values.customCharges.map((c, i) => (i === index ? { ...c, mode } : c))),
            inputLabel: t("pricing.chargeAmount", { number: index + 1 }),
            value: row.amount,
            onValue: (value) => setField("customCharges", values.customCharges.map((c, i) => (i === index ? { ...c, amount: value } : c))),
          })}
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("pricing.removeCharge", { number: index + 1 })}
            onClick={() => setField("customCharges", values.customCharges.filter((_, i) => i !== index))}
          >
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      {values.customCharges.length < MAX_CUSTOM_CHARGES && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => setField("customCharges", [...values.customCharges, { label: "", amount: "", mode: "FIXED" }])}
        >
          <Plus className="size-4" /> {t("pricing.addCharge")}
        </Button>
      )}
    </div>
    {tax && <OrderTaxFields setup={tax} rows={values.tax} off={values.taxOff} charged={taxLines} onChange={(change) => setValues((prev) => ({ ...prev, ...change }))} />}
    <div className="flex items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 text-accent-foreground">
      <span className="flex flex-col">
        <span className="font-semibold">{t("summary.grandTotal")}</span>
        <span className="text-xs font-normal">{t("pricing.grandTotalHelp")}</span>
      </span>
      <span className="text-xl font-semibold">{money(total)}</span>
    </div>
    <div className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-xs text-info">
      <Info className="mt-0.5 size-4 shrink-0" />
      <span>{tq("paymentNote")}</span>
    </div>
  </SummaryCard>
  );

  const pricingSummaryCard = (
    <SummaryCard icon={Wallet} title={t("pricing.title")}>
      <div className="flex flex-col gap-3 text-sm">
        {[
          { label: t("summary.totalAmount"), amount: mealItemsSubtotal + mealsSubtotal },
          ...((Number(values.childBelow5Count) || 0) + (Number(values.child5To10Count) || 0) > 0 ? [{ label: t("summary.childrenCharges"), amount: childrenCharge }] : []),
          { label: t("summary.transportation"), amount: transportationCostNum },
          { label: t("summary.otherCharges"), amount: otherChargesNum },
          ...customChargeLines,
          { label: t("summary.discount"), amount: discountNum },
          ...taxLines.map((line) => ({ label: taxLabel(line), amount: line.amount })),
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{row.label}</span>
            <span className="font-medium">{money(row.amount)}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 font-semibold text-accent-foreground">
        <span>{t("summary.grandTotal")}</span>
        <span className="text-lg">{money(total)}</span>
      </div>
    </SummaryCard>
  );

  // A locked quotation keeps every field on screen at full strength but cannot change them (as an order does): a disabled fieldset covers the
  // inputs and buttons, and the pointer rules cover the dropdowns, which are not native controls. The menu builder shows its own read-only plan.
  const freeze = (node: React.ReactNode) =>
    locked ? (
      <fieldset disabled className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0 [&_:disabled]:bg-muted! [&_:disabled]:opacity-100! [&_button]:pointer-events-none [&_[role=combobox]]:pointer-events-none" data-testid="quotation-locked-fields">
        {node}
      </fieldset>
    ) : (
      node
    );

  const tabs: FormTab[] = [
    {
      id: "details",
      label: t("tabs.details"),
      // Customer and guests side by side, the event below them, as on an order.
      panel: (
        <>
          {freeze(
            <>
              <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2 [&>*]:h-full">
                {customerSection}
                {guestSection}
              </div>
              {eventSection}
            </>,
          )}
          {kindDialog}
          {singleAskDialog}
        </>
      ),
    },
    { id: "menu", label: tq("tabs.buildMenu"), panel: buildMenuTab },
    ...(showPrices ? [{ id: "pricing", label: tq("tabs.pricing"), panel: freeze(pricingEditorCard) }] : []),
    { id: "additional", label: t("tabs.additional"), panel: freeze(additionalSection) },
  ];

  return (
    <>
      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">{header}</div>
          <div className="flex flex-wrap items-center gap-2">
            {headerActions}
            <Button type="button" variant="outline" render={<Link href={cancelHref} />} nativeButton={false}>
              {tCommon("cancel")}
            </Button>
            {!locked && (
              <Button type="submit" disabled={pending}>
                {pending ? tCommon("saving") : submitLabel}
              </Button>
            )}
          </div>
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        {locked && quotationId && status && <QuotationLockBanner quotationId={quotationId} status={status} />}

        {beforeContent}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          {/* ---------------- Main column ---------------- */}
          <div className="flex min-w-0 flex-col gap-4">
            <FormTabs tabs={tabs} idPrefix="quote" />
          </div>

          {/* ---------------- Summary column ---------------- */}
          <aside className="flex min-w-0 flex-col gap-4">
            {summaryCard}
            {showPrices && pricingSummaryCard}
          </aside>
        </div>
      </form>
      {afterContent}
    </>
  );
}
