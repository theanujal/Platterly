import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "@/app/(app)/orders/orders-namespaces";
import { MenuPlanningSection, type MealSelection, type MenuOption } from "../menu-planning-section";
import type { PickedItem } from "../food-item-selection-drawer";
import { createTranslator } from "use-intl";
import hi from "../../../../packages/messages/hi.json";
import ta from "../../../../packages/messages/ta.json";
import { QUOTATIONS_NAMESPACES } from "@/app/(app)/quotations/quotations-namespaces";

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, ORDERS_NAMESPACES) as Messages;
const TA = ta as unknown as Messages;
// What a Hindi page gets before the drafts land: English overlaid by the Hindi catalogs that exist.
const HI: Messages = { ...EN, mealType: (hi as unknown as Messages).mealType };
const HI_MEAL = HI.mealType as Record<string, string>;

/** Static markup without React's `<!-- -->` text-node separators, which only show where JSX joined two text pieces. */
const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");

const menus: MenuOption[] = [
  { id: "m1", name: "Thali Special", menuType: "VEGETARIAN", price: 450, childUnder5Chargeable: false, childUnder5Price: null, child5To10PricingType: "PERCENTAGE", child5To10PriceValue: null },
  { id: "m2", name: "Royal Feast", menuType: "NON_VEGETARIAN", price: 900, childUnder5Chargeable: false, childUnder5Price: null, child5To10PricingType: "PERCENTAGE", child5To10PriceValue: null },
];
const item = (n: number, over: Partial<PickedItem> = {}): PickedItem => ({ key: `k${n}`, itemType: "MENU_ITEM", catalogId: `c${n}`, name: `Paneer Tikka ${n}`, unitPrice: 100, perGuest: false, ...over });
const threeItems = [item(1), item(2, { perGuest: true }), item(3, { itemType: "ADD_ON", name: "Mocktail Bar" })];
const DAYS = ["2026-03-05", "2026-03-06"];
/** A 2-day, 3-meal plan: Breakfast with dishes, Lunch with a menu and no dishes, Dinner with nothing yet. */
const plan: MealSelection[] = [
  { date: DAYS[0], mealType: "BREAKFAST", price: "450", menuId: "m1", items: threeItems },
  { date: DAYS[0], mealType: "LUNCH", price: "", menuId: "m2", items: [] },
  { date: DAYS[0], mealType: "DINNER", price: "", menuId: "", items: [] },
];

const base = {
  idPrefix: "order",
  days: DAYS,
  mealPlanEntries: plan,
  onChange: () => {},
  menus,
  menuPreference: "VEGETARIAN",
  onMenuPreferenceChange: () => {},
  individualPricingEnabled: false,
  guestsForPricing: 100,
  loadPickerData: async () => null,
  foodDialogTarget: null,
  onOpenFoodDialog: () => {},
  onCloseFoodDialog: () => {},
};
type Props = Parameters<typeof MenuPlanningSection>[0];
const planner = (over: Partial<Props> = {}) => h(MenuPlanningSection, { ...base, ...over });

/** Every layout the planner has, each with the text it can show without a click. */
const CASES: Record<string, Partial<Props>> = {
  "approval tab, editable": { sectioned: true, keepOneMeal: true, kindOf: () => "MULTI", outsideDays: [DAYS[1]], priceInPricingTab: true },
  "approval tab, read only with compare": {
    sectioned: true,
    readOnly: true,
    compare: { highlight: new Set([`${DAYS[0]}|BREAKFAST|c1`]), highlightLabel: "Added since", missing: { [`${DAYS[0]}|BREAKFAST`]: [{ name: "Gulab Jamun", catalogId: "g1" }] }, missingLabel: "Not in current" },
  },
  "approval tab, big meal": { sectioned: true, mealPlanEntries: [{ date: DAYS[0], mealType: "LUNCH", price: "", menuId: "m1", items: Array.from({ length: 13 }, (_, i) => item(i + 1, i === 12 ? { itemType: "ADD_ON" } : i === 11 ? { perGuest: true } : {})) }] },
  "approval tab, read only, empty date": { sectioned: true, readOnly: true, mealPlanEntries: [{ ...plan[0], date: DAYS[1] }] },
  "quotation, one day, no preference, own prices": { idPrefix: "quote", mealSlotTestIdPrefix: "quote-", days: [DAYS[0]], menuPreference: "", individualPricingEnabled: true, mealPlanEntries: [plan[0], { ...plan[2], mealType: "HITEA" }, { ...plan[2], mealType: "OTHER" }] },
  "quotation, two days, no prices": { idPrefix: "quote", hidePrices: true, menuPreference: "NON_VEGETARIAN" },
  "quotation, no dates": { days: [], mealPlanEntries: [] },
};

describe("menu planner text (L2 area 4, Task 5)", () => {
  it.each(Object.entries(CASES))("English stays as before: %s", (_name, over) => {
    expect(render(planner(over))).toMatchSnapshot();
  });

  it("renders inside the orders provider and the quotation provider", () => {
    const quote = areaMessages(en as unknown as Messages, QUOTATIONS_NAMESPACES) as Messages;
    expect(QUOTATIONS_NAMESPACES).toEqual(expect.arrayContaining(["menuPlanner", "mealType"]));
    expect(ORDERS_NAMESPACES).toContain("menuPlanner");
    for (const over of Object.values(CASES)) {
      expect(render(planner(over), quote)).toBe(render(planner(over)));
    }
  });

  it("meal names and dates follow the language; typed names stay as typed", () => {
    const html = render(planner(CASES["approval tab, editable"]), HI, "hi");
    for (const meal of ["BREAKFAST", "LUNCH", "DINNER"] as const) expect(html).toContain(HI_MEAL[meal]);
    expect(html).not.toMatch(/>Breakfast<|>Lunch<|>Dinner<|Breakfast, Lunch/);
    expect(html).not.toMatch(/Thu|Mar/);
    const ta = render(planner(CASES["approval tab, read only with compare"]), { ...EN, mealType: TA.mealType }, "ta");
    for (const typed of ["Thali Special", "Paneer Tikka 1", "Mocktail Bar", "Gulab Jamun"]) expect(ta).toContain(typed);
  });

  // The drawer and the two confirm dialogs only open on a click (portals render nothing here): their English is checked against today's text.
  it("English of the drawer, the dialogs and the copy popover is today's text", () => {
    const t = createTranslator({ locale: "en", messages: en, namespace: "menuPlanner" });
    const expected: [string, string][] = [
      [t("dates.applyTo", { count: 0 }), "Apply to  dates"],
      [t("dates.applyTo", { count: 1 }), "Apply to 1 date"],
      [t("dates.applyTo", { count: 3 }), "Apply to 3 dates"],
      [t("dates.copyTo"), "Copy this date's meals to"],
      [t("confirm.removeTitle", { meal: "Breakfast", date: "5 Mar" }), "Remove Breakfast on 5 Mar?"],
      [t("confirm.removeBody", { count: 0, kind: "none" }), "This removes its menu, price. You can't undo this. It is only saved when you save the order or quotation, so leaving without saving keeps the old meal."],
      [t("confirm.removeBody", { count: 1, kind: "single" }), "This removes its menu, price and the 1 dish picked. You can't undo this. It is only saved when you save the order or quotation, so leaving without saving keeps the old meal. With only one meal type left, this becomes a Single Order."],
      [t("confirm.removeBody", { count: 2, kind: "multi" }), "This removes its menu, price and the 2 dishes picked. You can't undo this. It is only saved when you save the order or quotation, so leaving without saving keeps the old meal. This becomes a Multi Order."],
      [t("confirm.multiTitle"), "This will be a Multi Order"],
      [t("confirm.multiBody", { meal: "Dinner" }), "Adding Dinner gives the order more than one meal type, so it becomes a Multi Order. The order type is updated when you save. Add it?"],
      [t("drawer.description", { menu: "Thali Special" }), "Choose the dishes and add-ons for Thali Special."],
      [t("drawer.search"), "Search food items…"],
      [t("drawer.picked", { picked: 1, max: 2 }), "1/2"],
      [t("drawer.pickedShort", { picked: 0, max: 2, count: 2 }), "0/2 · pick 2 more"],
      [t("drawer.extraPrice", { amount: "₹50,000" }), "Extra · ₹50,000"],
      [t("drawer.perPlatePrice", { price: "₹50", total: "₹50,000", count: "1000" }), "₹50 / plate · ₹50,000 for 1000 guests"],
      [t("drawer.flatPrice", { price: "₹500" }), "₹500 flat"],
      [t("drawer.footer", { items: 1, addOns: 0 }), "1 item selected"],
      [t("drawer.footer", { items: 0, addOns: 1 }), "0 items selected · 1 add-on"],
      [t("drawer.footer", { items: 5, addOns: 2 }), "5 items selected · 2 add-ons"],
      [t("drawer.pickMoreFrom", { count: 2, name: "Starters" }), "Pick 2 more from Starters"],
      [t("drawer.extraIncluded", { cap: 1, category: "Starters" }), "1 item is included from “Starters”, and you have picked them all."],
      [t("drawer.extraIncluded", { cap: 3, category: "Starters" }), "3 items are included from “Starters”, and you have picked them all."],
      [t.markup("drawer.extraBody", { name: "Naan", price: "₹50", count: "1000", total: "₹50,000", b: (c) => `[${c}]` }), "[Naan] will be added as an extra item, charged for every guest: ₹50 × 1000 guests = [₹50,000]."],
      [t.markup("drawer.extraBodyNoPrice", { name: "Naan", b: (c) => `[${c}]` }), "[Naan] will be added as an extra item, charged for every guest."],
    ];
    for (const [got, want] of expected) expect(got).toBe(want);
    // Single words and plain lines, as they stand in the drawer today.
    expect([
      "drawer.title", "drawer.fallbackDescription", "drawer.vegOnly", "drawer.clearAll", "drawer.empty", "drawer.categories", "drawer.items", "drawer.selectAll",
      "drawer.noMatch", "drawer.included", "drawer.veg", "drawer.nonVeg", "drawer.extra", "drawer.includedInPackage", "drawer.perPlateCharge", "drawer.onceCharge",
      "drawer.save", "drawer.extraTitle", "drawer.addExtra", "drawer.addOnsOptional", "dishes.addOns", "dishes.otherItems", "confirm.remove", "confirm.addMeal",
    ].map((key) => t(key as never))).toEqual([
      "Select Menu Items", "Select the items you want to include in this menu.", "Showing vegetarian dishes only.", "Clear All", "This menu has no food items yet.", "Categories", "Items", "Select All",
      "No food items match your search.", "Included items", "Veg", "Non-Veg", "Extra", "Included in package", "Charged per plate", "Charged once",
      "Save Items", "Add Extra Item?", "Add as Extra Item", "Add-ons (Optional)", "Add-ons", "Other Items", "Remove", "Add meal",
    ]);
  });
});
