import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "../../../orders/orders-namespaces";
import { KITCHEN_NAMESPACES } from "../../kitchen-namespaces";
import { StageActions } from "../stage-actions";
import { PrepMeals, type PrepMeal } from "../prep-meals";
import { PrepSheetActions } from "../prep-sheet-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/kitchen-dashboard/x", useSearchParams: () => new URLSearchParams() }));
vi.mock("../../actions", () => ({ setKitchenProductionStatusAction: async () => ({ ok: true }) }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
const KITCHEN = areaMessages(EN, KITCHEN_NAMESPACES) as Messages;
const ORDERS = areaMessages(EN, ORDERS_NAMESPACES) as Messages;
function withOverrides(base: Messages, overrides: Record<string, string>): Messages {
  const copy = structuredClone(base);
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: Record<string, unknown> = copy;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys.at(-1)!] = value;
  }
  return copy;
}
const render = (el: React.ReactElement, messages: Messages = KITCHEN, locale: Locale = "en") => renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el }));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const meal = (key: string, mealType: PrepMeal["mealType"], items: number): PrepMeal => ({
  key,
  mealType,
  dateLabel: "Sun, 6 Dec",
  menuName: items ? "Gold" : null,
  categories: items ? [{ name: "Main Course", items: Array.from({ length: items }, (_, i) => ({ name: `Dish ${i + 1}`, image: null, guestQuantity: 100, cookQuantity: 110 })) }] : [],
});

describe("prep sheet text (L2 area 3, Task 3)", () => {
  it("StageActions works under the orders provider alone (the order page's approval-only view)", () => {
    const html = render(h(StageActions, { menuSelectionId: "ms_1", currentStage: "PENDING" }), ORDERS);
    expect(text(html)).toContain("Mark as In Preparation");
    expect(html).toContain('aria-label="Change stage"');
    const hi = withOverrides(ORDERS, { "stageControl.markAs": "{stage} पर ले जाएँ", "kitchenStage.IN_PREPARATION": "तैयारी में" });
    expect(text(render(h(StageActions, { menuSelectionId: "ms_1", currentStage: "PENDING" }), hi, "hi"))).toContain("तैयारी में पर ले जाएँ");
  });

  it("StageActions on Delivered shows the stage name alone", () => {
    expect(text(render(h(StageActions, { menuSelectionId: "ms_1", currentStage: "DELIVERED" })))).toContain("Delivered");
  });

  it("PrepMeals keeps today's English: item counts, portions, columns, labels", () => {
    const meals = [meal("a", "LUNCH", 2), meal("b", "HITEA", 1), meal("c", "BREAKFAST", 0)];
    const html = render(h(PrepMeals, { meals, guests: 100, extraPercent: 10, isMultiOrder: true }));
    const t = text(html);
    for (const s of ["2 items to prepare · Gold", "1 item", "100 guests", "Cook for 110 portions (10% extra)", "Guest Qty", "Cook Qty (10% extra)", "Main Course (2 items)", "Hi-Tea", "Lunch", "Breakfast"]) expect(t).toContain(s);
    for (const label of ['aria-label="Previous meal"', 'aria-label="Next meal"', 'aria-label="Meals"', 'aria-label="Lunch preparation"']) expect(html).toContain(label);
    expect(text(render(h(PrepMeals, { meals: [meal("c", "BREAKFAST", 0)], guests: 100, extraPercent: 10, isMultiOrder: false })))).toContain("No dishes picked for this meal.");
    const big = text(render(h(PrepMeals, { meals: [meal("a", "LUNCH", 1)], guests: 1200, extraPercent: 10, isMultiOrder: false })));
    expect(big).toContain("1200 guests"); // raw numbers, as before (no grouping)
    expect(big).toContain("Cook for 1320 portions (10% extra)");
  });

  it("dish and menu names stay as typed under another language", () => {
    const t = text(render(h(PrepMeals, { meals: [meal("a", "LUNCH", 1)], guests: 100, extraPercent: 10, isMultiOrder: false }), withOverrides(KITCHEN, { "mealType.LUNCH": "மதிய உணவு" }), "ta"));
    expect(t).toContain("மதிய உணவு");
    expect(t).toContain("Dish 1");
    expect(t).toContain("Gold");
  });

  it("on a phone the dish name has its own line above the two quantities (#163)", () => {
    const html = render(h(PrepMeals, { meals: [meal("a", "LUNCH", 1)], guests: 100, extraPercent: 10, isMultiOrder: false }));
    expect(html.match(/col-span-2 sm:col-span-1/g)).toHaveLength(2); // the category header and the dish
    expect(html).not.toMatch(/class="truncate">Dish 1/);
  });

  it("PrepSheetActions keeps Print and Download PDF", () => {
    const t = text(render(h(PrepSheetActions, { pdfUrl: "/kitchen-dashboard/x/pdf" })));
    expect(t).toContain("Print");
    expect(t).toContain("Download PDF");
  });
});
