import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import hi from "../../../../../../packages/messages/hi.json";
import { areaMessages, clientMessages } from "@/i18n/client-messages";
import { VENUE_TYPE_OPTIONS } from "@/modules/menu-approvals/venue-options";
import { orderMissingFields } from "@/modules/orders/required-fields";
import { CustomerCombobox } from "@/components/customers/customer-combobox";
import { ORDERS_NAMESPACES } from "../../orders-namespaces";
import { SameVenueQuestion, missingEventVenueField, type EventVenueValues } from "../event-venues-editor";
import { requiredFieldMessage } from "../required-text";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/orders/new", useSearchParams: () => new URLSearchParams() }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
function withOverrides(overrides: Record<string, string>): Messages {
  const copy = structuredClone(EN);
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: Record<string, unknown> = copy;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys.at(-1)!] = value;
  }
  return copy;
}
const render = (el: React.ReactElement, messages: Messages, locale: Locale = "en") => renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el }));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const tr = (messages: object, locale: string) => createTranslator({ locale: locale as "en", messages: messages as never }) as unknown as (key: string, values?: Record<string, unknown>) => string;
const tEn = tr(en, "en");

const emptyVenue: EventVenueValues = { venueType: "", venue: "", venueDoorNumber: "", venueTower: "", venueFloor: "", eventAddress: "", venueLandmark: "", venueContactName: "", venueContactPhone: "", venueAccessInstructions: "", cookingInstructions: "", gasElectricAvailable: false, liveCounterAvailable: false };

describe("order form text (L2 area 2, Part C)", () => {
  it("the customer picker's text comes from common.customerPicker, so the quotation form needs no orders provider", () => {
    const el = h(CustomerCombobox, { id: "c", initialCustomer: null, onSelect: () => {}, onSearch: async () => [], onCreate: async () => ({ ok: true, customer: { id: "x", name: "x", phone: "", email: null } }) } as never);
    expect(render(el, clientMessages(EN) as Messages)).toContain('placeholder="Search customer..."');
    expect(render(el, clientMessages(withOverrides({ "common.customerPicker.search": "ग्राहक खोजें..." })) as Messages, "hi")).toContain('placeholder="ग्राहक खोजें..."');
  });

  it("the venue question counts the events with a plural in every language", () => {
    const at = (events: number, messages: Messages, locale: Locale = "en") => text(render(h(SameVenueQuestion, { events, sameForAll: true, onChange: () => {} }), areaMessages(messages, ORDERS_NAMESPACES) as Messages, locale));
    expect(at(2, EN)).toContain("Is the venue and delivery the same for all 2 events?");
    expect(at(1000, EN)).toContain("Is the venue and delivery the same for all 1000 events?");
    expect(at(2, EN)).toContain("Yes, the same for all events");
    const hiText = at(3, withOverrides({ "orders.form.venueQuestion.title": "क्या सभी {events} कार्यक्रमों के लिए स्थान और डिलीवरी एक ही है?" }), "hi");
    expect(hiText).toContain("क्या सभी 3 कार्यक्रमों");
  });

  it("names a missing venue field by key, and the keys' English is the old English", () => {
    expect(missingEventVenueField(emptyVenue)).toBe("venueType");
    expect(missingEventVenueField({ ...emptyVenue, venueType: "HOTEL" })).toBe("venue");
    expect(missingEventVenueField({ ...emptyVenue, venueType: "HOTEL", venue: "A", eventAddress: "B", venueContactName: "C" })).toBe("venueContactPhone");
    const fields = EN.orders.form as Record<string, Record<string, string>>;
    expect([fields.fields.venueType, fields.fields.venue, fields.fields.eventAddress, fields.fields.venueContactName, fields.fields.venueContactPhone]).toEqual(["Venue Type", "Venue / Building Name", "Complete Venue Address", "Venue Contact Person", "Contact Number"]);
  });

  it("words a required field the same as the server did, in any language", () => {
    for (const field of orderMissingFields({})) {
      const before = field === "Adults" ? "Adults: enter at least 1 guest." : `${field} is required.`;
      expect(requiredFieldMessage(field, tEn), field).toBe(before);
    }
    expect(requiredFieldMessage("Event Type", tr(withOverrides({ "orders.form.fields.eventType": "कार्यक्रम का प्रकार", "orders.errors.missingField": "{field} ज़रूरी है।" }), "hi"))).toBe("कार्यक्रम का प्रकार ज़रूरी है।");
  });

  it("builds the summary's details exactly as the form did", () => {
    expect(tEn("orders.form.summary.noCharge", { count: 3 })).toBe("3 · no charge");
    expect(tEn("orders.form.summary.percentOfSubtotal", { percent: "10" })).toBe("10% of subtotal");
    expect(tEn("orders.form.summary.perHead", { count: 4, amount: "₹250" })).toBe("4 × ₹250");
    expect(tEn("orders.form.eventMissing.title", { count: 1 })).toBe("1 event detail is still needed");
    expect(tEn("orders.form.eventMissing.title", { count: 3 })).toBe("3 event details are still needed");
    expect(tEn("orders.form.slotTitle", { day: 2, meal: "Lunch" })).toBe("Day 2 · Lunch");
    expect(tEn("orders.form.unsaved", { parts: "the order details and the meal plan" })).toBe("Unsaved changes in the order details and the meal plan.");
    const loss = (dates: number, meals: number) => tEn("orders.form.kindDialog.singleLoss", { date: "5 Dec 2026", dates, meals });
    expect(loss(2, 0)).toBe("Single Order keeps one date (5 Dec 2026) and one meal type. This removes 2 extra dates. Cancel to keep everything as it is.");
    expect(loss(1, 3)).toBe("Single Order keeps one date (5 Dec 2026) and one meal type. This removes 1 extra date and 3 planned meals, with their menus and food items. Cancel to keep everything as it is.");
    expect(loss(0, 1)).toBe("Single Order keeps one date (5 Dec 2026) and one meal type. This removes 1 planned meal, with their menus and food items. Cancel to keep everything as it is.");
  });

  it("a drafted language keeps the numbers where its own sentence puts them", () => {
    const hiT = tr(hi, "hi");
    expect(hiT("orders.form.summary.percentOfSubtotal", { percent: "10" })).toBe("उप-योग का 10%");
    expect(hiT("orders.form.kindDialog.singleLoss", { date: "5 दिस॰ 2026", dates: 1, meals: 3 })).toContain("(5 दिस॰ 2026)");
    expect(hiT("orders.form.kindDialog.singleLoss", { date: "5 दिस॰ 2026", dates: 1, meals: 3 })).toContain("1 अतिरिक्त तारीख़ और 3 तय भोजन");
  });

  it("keeps the venue option values and takes the labels from the catalog", () => {
    expect(VENUE_TYPE_OPTIONS.map((o) => o.value)).toEqual(Object.keys(EN.venueType));
    for (const o of VENUE_TYPE_OPTIONS) expect(EN.venueType[o.value], o.value).toBe(o.label);
  });
});
