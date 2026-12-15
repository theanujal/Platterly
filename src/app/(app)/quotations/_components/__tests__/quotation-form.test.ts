import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import hi from "../../../../../../packages/messages/hi.json";
import { areaMessages } from "@/i18n/client-messages";
import { QUOTATIONS_NAMESPACES } from "../../quotations-namespaces";
import type { MenuOption } from "@/components/catalog/menu-planning-section";
import { formatDateRange } from "@/modules/orders/order-card";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/quotations/new", useSearchParams: () => new URLSearchParams() }));
vi.mock("../../../orders/actions", () => ({ getOrderCountsByDayAction: async () => ({}), searchCustomersAction: async () => [], createCustomerForOrderAction: async () => ({ ok: false }) }));
vi.mock("../../actions", () => ({ getMenuForQuotationPickerAction: async () => null }));
const { QuotationForm, quotationFormError, EMPTY_QUOTATION_VALUES } = await import("../quotation-form");

type Messages = Record<string, Record<string, unknown>>;
type Values = typeof EMPTY_QUOTATION_VALUES;

function overlay(base: object, overrides: Record<string, string>): Messages {
  const copy = structuredClone(base) as Messages;
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: Record<string, unknown> = copy;
    for (const k of keys.slice(0, -1)) node = (node[k] ??= {}) as Record<string, unknown>;
    node[keys.at(-1)!] = value;
  }
  return copy;
}

// Fixed Hindi words for the new quotation keys (the drafts come in Task 6), laid over hi.json, so the test doesn't depend on the drafts' wording.
const HI_NEW: Record<string, string> = {
  "quotations.form.customerDescription": "यह कोटेशन किसके लिए है।",
  "quotations.form.summaryTitle": "कोटेशन सारांश",
  "quotations.form.tabs.buildMenu": "मेन्यू बनाएँ",
  "quotations.form.tabs.pricing": "मूल्य",
  "quotations.form.validFor": "मान्य",
  "quotations.form.terms": "शर्तें",
  "quotations.form.paymentNote": "कोटेशन पर भुगतान दर्ज नहीं होता।",
  "quotations.form.tooSoonOwner": "कार्यक्रम {days} दिन से कम दूर है — मालिक के रूप में सहेज सकते हैं।",
  "quotations.form.errors.tooSoon": "{days} दिन से कम दूर के कार्यक्रम का कोटेशन नहीं बनता। मालिक से कहें।",
  "quotations.form.errors.menuPreference": "भोजन सहेजने से पहले मेन्यू पसंद चुनें।",
  "quotations.form.errors.emptyMeal": "{meal} के लिए व्यंजन चुनें, या भोजन हटाएँ।",
  "quotations.form.errors.emptyMealOn": "{date} को {meal} के लिए व्यंजन चुनें, या भोजन हटाएँ।",
  "orders.form.fields.venueLocation": "कार्यक्रम स्थल",
};
const EN_ALL = en as unknown as Messages;
// Hindi from hi.json; the quotation keys hi.json lacks fall back to English first, then the fixed words above.
const HI_ALL = overlay({ ...EN_ALL, ...(hi as unknown as Messages), quotations: { ...EN_ALL.quotations, ...((hi as unknown as Messages).quotations ?? {}) } }, HI_NEW);
const EN_AREA = areaMessages(EN_ALL, QUOTATIONS_NAMESPACES) as Messages;
const HI_AREA = areaMessages(HI_ALL, QUOTATIONS_NAMESPACES) as Messages;

const render = (props: Record<string, unknown>, messages: Messages = EN_AREA, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: h(QuotationForm, { ...BASE_PROPS, ...props } as never) }));
// The phone field's country list is not the form's text: left out.
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<option[^>]*>[^<]*<\/option>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/\s+/g, " ");
// The labels and placeholders too: half the form's words are aria-labels.
const attrs = (html: string) => [...html.matchAll(/(?:aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1]).join(" | ");
const tr = (messages: object, locale: string) => createTranslator({ locale: locale as "en", messages: messages as never }) as unknown as (key: string, values?: Record<string, string | number>) => string;

const menus: MenuOption[] = [
  { id: "m1", name: "Gold Veg", menuType: "VEGETARIAN", price: 450, childUnder5Chargeable: true, childUnder5Price: 150, child5To10PricingType: "FIXED", child5To10PriceValue: 250 },
  { id: "m2", name: "Silver Veg", menuType: "VEGETARIAN", price: 300, childUnder5Chargeable: false, childUnder5Price: null, child5To10PricingType: "PERCENTAGE", child5To10PriceValue: 50 },
];
const customers = [{ id: "c1", name: "Priya Nair", phone: "+919876543210" }];
const eventTypes = [{ id: "e1", name: "Wedding" }];
const item = { key: "k1", itemType: "MENU_ITEM" as const, catalogId: "i1", name: "Paneer Tikka", unitPrice: 0, perGuest: false };
const BASE_PROPS = { customers, eventTypes, menus, header: h("h1", null, "HEADER"), canBypassDateRestriction: false, onSubmit: async () => ({ ok: true }), onSuccess: () => {}, submitLabel: "SUBMIT" };

const filled: Partial<Values> = {
  customerId: "c1",
  eventTypeId: "e1",
  menuPreference: "VEGETARIAN",
  venue: "Lotus Hall, Kochi",
  adultCount: "100",
  childBelow5Count: "5",
  child5To10Count: "3",
  validUntil: "2026-12-20",
  terms: "50% advance",
  notes: "No onion",
};
// Multi, two days, one day away, Individual Pricing on, a custom charge: an Owner may still save.
const R2 = { initialValues: { ...filled, orderKind: "MULTI", eventStartDate: "2026-12-08", eventEndDate: "2026-12-09", individualPricingEnabled: true, pricingMethod: "INDIVIDUAL", customCharges: [{ label: "Generator", amount: "2000", mode: "FIXED" }], discount: "10", discountMode: "PERCENTAGE", mealPlanEntries: [{ date: "2026-12-08", mealType: "LUNCH", price: "500", menuId: "m1", items: [item] }, { date: "2026-12-09", mealType: "DINNER", price: "", menuId: "m1", items: [item] }] }, status: "DRAFT", quotationId: "q1", canBypassDateRestriction: true };
// Single, ten days away, the menu's own prices, a menu with a free under-5 and a percentage 5–10 rate.
const R3 = { initialValues: { ...filled, eventStartDate: "2026-12-17", eventEndDate: "2026-12-17", mealPlanEntries: [{ date: "2026-12-17", mealType: "HITEA", price: "", menuId: "m2", items: [item] }] }, status: "CHANGES_REQUESTED", customerMessage: "Add a sweet", quotationId: "q1" };
// Too soon for a non-owner, children but no menu yet, today.
const R4 = { initialValues: { ...filled, eventStartDate: "2026-12-07", eventEndDate: "2026-12-07", mealPlanEntries: [{ date: "2026-12-07", mealType: "BREAKFAST", price: "", menuId: "", items: [] }] } };
const RENDERS: [string, Record<string, unknown>][] = [["new, empty, no customers", { customers: [] }], ["multi, owner, individual pricing", R2], ["single, menu prices", R3], ["too soon, no menu", R4]];

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-07T10:00:00+05:30"));
});
afterAll(() => vi.useRealTimers());

describe("quotation form text (L2 area 7, Task 4)", () => {
  it.each(RENDERS)("under en keeps today's English: %s", (_name, props) => {
    const html = render(props);
    expect(`${text(html)}\n--- ${attrs(html)}`).toMatchSnapshot();
  });

  it("under hi the form reads the order form's words and the quotation's own, and keeps what was typed", () => {
    const html = render(R2, HI_AREA, "hi");
    const all = `${text(html)} ${attrs(html)}`;
    const f = (hi as unknown as { orders: { form: Messages } }).orders.form;
    for (const word of [(f.sections.customer as Messages).title, (f.sections.event as Messages).title, (f.sections.guests as Messages).title, (f.fields as Messages).venueShort, (f.pricing as Messages).perPlate, (f.summary as Messages).grandTotal, (f.tabs as Messages).details, hi.orderKind.MULTI, hi.orders.card.countdown.startsIn]) expect(all, String(word)).toContain(String(word));
    for (const word of ["यह कोटेशन किसके लिए है।", "कोटेशन सारांश", "मेन्यू बनाएँ", "मान्य", "शर्तें", "कोटेशन पर भुगतान दर्ज नहीं होता।", "कार्यक्रम 2 दिन से कम दूर है", "कार्यक्रम स्थल"]) expect(all, word).toContain(word);
    for (const word of ["Customer Details", "Who this quotation is for.", "Event Information", "Quotation Summary", "Order Details", "Build Menu", "Starts in", "Valid for", "Venue Location", "Per Plate Pricing", "Grand Total", "Multi Order", "Lunch", "/ plate", "Cancel", "adults"]) expect(all, word).not.toContain(word);
    // The summary's dates and the per-plate rows' days in Hindi. (The shared date picker's own text is English on every form: not this task.)
    expect(all).toContain(formatDateRange(new Date("2026-12-08T00:00:00"), new Date("2026-12-09T00:00:00"), "hi"));
    expect(all).not.toContain("8 Dec – 9 Dec 2026");
    expect(all).not.toMatch(/(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d+ Dec/);
    for (const typed of ["Priya Nair", "Lotus Hall, Kochi", "50% advance", "No onion", "Gold Veg", "Generator", "Wedding"]) expect(all, typed).toContain(typed);
  });

  it("under hi the empty form's notes and the no-menu children note are keyed too", () => {
    const empty = text(render({ customers: [] }, overlay(HI_AREA, { "quotations.form.noCustomers": "अभी कोई ग्राहक नहीं" }), "hi"));
    expect(empty).toContain("अभी कोई ग्राहक नहीं");
    expect(empty).not.toContain("Not set");
    const noMenu = text(render(R4, overlay(HI_AREA, { "quotations.form.childrenFromMenu": "बच्चों का मूल्य पहले मेन्यू से।" }), "hi"));
    expect(noMenu).toContain("बच्चों का मूल्य पहले मेन्यू से।");
    expect(noMenu).toContain(HI_NEW["quotations.form.errors.tooSoon"].replace("{days}", "2"));
  });
});

describe("quotation form errors (Review Focus 1, 3, 4)", () => {
  const tEn = tr(EN_ALL, "en");
  const tHi = tr(HI_ALL, "hi");
  const ok: Values = { ...EMPTY_QUOTATION_VALUES, ...filled, eventStartDate: "2026-12-17", eventEndDate: "2026-12-17" } as Values;
  const ctx = { isNew: true, tooSoon: false, canBypass: false, days: 1 };
  const err = (v: Partial<Values>, t = tEn, c: Partial<typeof ctx> = {}) => quotationFormError({ ...ok, ...v }, { ...ctx, ...c }, t);

  it("words each missing field as the form did, and as the server does, in any language", () => {
    expect(err({})).toBeNull();
    expect(err({ customerId: "" })).toBe("A Customer is required.");
    expect(err({ eventTypeId: "" })).toBe("Event Type is required.");
    expect(err({ eventStartDate: "" })).toBe("Event Date is required.");
    expect(err({ venue: " " })).toBe("Venue Location is required.");
    expect(err({ adultCount: "0" })).toBe("Adults: enter at least 1 guest.");
    expect(err({ customerId: "" }, tHi)).toBe(hi.orders.form.errors.customerRequired);
    expect(err({ venue: "" }, tHi)).toBe(hi.orders.errors.missingField.replace("{field}", "कार्यक्रम स्थल"));
    expect(err({ eventTypeId: "" }, tHi)).toBe(hi.orders.errors.missingField.replace("{field}", hi.orders.form.fields.eventType));
    expect(err({ adultCount: "" }, tHi)).toBe(hi.orders.errors.adultsRequired);
  });

  it("keeps the 2-days rule with the number as a value; an Owner still passes", () => {
    expect(err({}, tEn, { tooSoon: true })).toBe("Quotations can't normally be created or edited for an event less than 2 days away. Ask an Owner.");
    expect(err({}, tHi, { tooSoon: true })).toBe("2 दिन से कम दूर के कार्यक्रम का कोटेशन नहीं बनता। मालिक से कहें।");
    expect(err({}, tEn, { tooSoon: true, canBypass: true })).toBeNull();
  });

  it("asks for a menu preference on a new quotation only", () => {
    const meal = { date: "2026-12-17", mealType: "LUNCH" as const, price: "", menuId: "", items: [] };
    expect(err({ menuPreference: "", mealPlanEntries: [meal] })).toBe("Choose a Menu Preference (Vegetarian or Non-Vegetarian) before saving the meals.");
    expect(err({ menuPreference: "", mealPlanEntries: [meal] }, tHi)).toBe(HI_NEW["quotations.form.errors.menuPreference"]);
    expect(err({ menuPreference: "", mealPlanEntries: [meal] }, tEn, { isNew: false })).toBeNull();
  });

  it("names an empty meal, with its date only on a quotation of several days", () => {
    const empty = { date: "2026-12-18", mealType: "LUNCH" as const, price: "", menuId: "m1", items: [] };
    expect(err({ mealPlanEntries: [empty] })).toBe("Select food items for Lunch, or remove the meal.");
    expect(err({ mealPlanEntries: [empty] }, tEn, { days: 2 })).toBe("Select food items for Lunch on 2026-12-18, or remove the meal.");
    expect(err({ mealPlanEntries: [empty] }, tHi)).toBe(`${hi.mealType.LUNCH} के लिए व्यंजन चुनें, या भोजन हटाएँ।`);
    expect(err({ mealPlanEntries: [empty] }, tHi, { days: 2 })).toBe(`2026-12-18 को ${hi.mealType.LUNCH} के लिए व्यंजन चुनें, या भोजन हटाएँ।`);
    expect(err({ mealPlanEntries: [{ ...empty, items: [item] }] })).toBeNull();
  });
});
