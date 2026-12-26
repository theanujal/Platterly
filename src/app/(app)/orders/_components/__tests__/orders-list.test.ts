import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import type { Locale } from "@platterly/messages";
import { describe, expect, it, vi } from "vitest";
import en from "../../../../../../packages/messages/en.json";
import { areaMessages, clientMessages } from "@/i18n/client-messages";
import { CatalogBrowser, type CatalogEntry } from "@/components/catalog/catalog-browser";
import { ORDERS_NAMESPACES } from "../../orders-namespaces";
import { OrderCard } from "../order-card";
import { OrderListCells } from "../order-list-row";
import { OrdersFilterBar } from "../orders-filter-bar";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/orders", useSearchParams: () => new URLSearchParams() }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
/** A deep copy of English with some keys replaced, standing in for a language whose drafts don't exist yet. */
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
const render = (el: React.ReactElement, messages: Messages, locale: Locale = "en") => renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, children: el }));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const NOW = new Date("2026-12-03T06:00:00Z");
const order = (over: Record<string, unknown> = {}) =>
  ({
    id: "ord_1",
    orderNumber: "AT-0001",
    orderKind: "MULTI",
    status: "APPROVED",
    paymentStatus: "PARTIALLY_PAID",
    total: 30000,
    advance: 10000,
    eventStartDate: new Date("2026-12-08T00:00:00Z"),
    eventEndDate: new Date("2026-12-09T00:00:00Z"),
    customer: { name: "Asha Rao", phone: "9999999999" },
    venue: "Lakeview Banquets",
    eventType: null,
    events: [{ menuSelection: { status: "SENT_TO_CUSTOMER", currentVersion: 1 } }],
    totalParticipants: 120,
    adultCount: 120,
    childBelow5Count: 0,
    child5To10Count: 0,
    ...over,
  }) as never;

const KM = { currency: "INR", locale: "en-IN" } as const;

describe("orders list text (L2 area 2, Part A)", () => {
  it("the catalog list's own text comes from common.catalog, so it works on a page with no orders provider", () => {
    const entries: CatalogEntry[] = Array.from({ length: 42 }, (_, i) => ({ id: `e${i}`, href: `/x/${i}`, searchText: `entry ${i}`, card: h("div", null, `card ${i}`), listRow: h("td", null, `row ${i}`) }));
    const props = { entries, columns: ["Name"], emptyLabel: "Nothing", defaultView: "list" as const };
    const plain = clientMessages(EN) as Messages;
    const enText = text(render(h(CatalogBrowser, props), plain));
    expect(enText).toContain("Showing 1–10 of 42");
    expect(enText).toContain("Page 1 of 5");
    expect(enText).toContain("Rows per page");
    const hiText = text(render(h(CatalogBrowser, props), clientMessages(withOverrides({ "common.catalog.showing": "{from}–{to} / {total} दिखाए गए", "common.catalog.page": "पेज {page} / {pages}" })) as Messages, "hi"));
    expect(hiText).toContain("1–10 / 42 दिखाए गए");
    expect(hiText).toContain("पेज 1 / 5");
  });

  it("the order card shows the kind, countdown, payment and menu approval in the person's language", () => {
    const el = h(OrderCard, { order: order(), now: NOW, timeZone: "Asia/Kolkata", km: KM, canEdit: true, canDelete: true });
    const enText = text(render(el, areaMessages(EN, ORDERS_NAMESPACES) as Messages));
    for (const s of ["Multi Order", "Event Date", "8–9 Dec 2026", "Starts in", "5 days", "Menu sent", "Waiting for customer approval.", "Order Amount", "₹30,000", "Partially Paid", "₹10,000 paid · ₹20,000 pending"]) expect(enText, s).toContain(s);
    const hi = withOverrides({ "orderKind.MULTI": "बहु ऑर्डर", "orders.card.countdown.startsIn": "शुरू होने में", "orders.card.menuApproval.SENT_TO_CUSTOMER.title": "मेनू भेजा गया", "orders.card.payment.partial": "{paid} मिले · {pending} बाकी" });
    const hiText = text(render(el, areaMessages(hi, ORDERS_NAMESPACES) as Messages, "hi"));
    for (const s of ["बहु ऑर्डर", "शुरू होने में", "मेनू भेजा गया", "₹10,000 मिले · ₹20,000 बाकी"]) expect(hiText, s).toContain(s);
  });

  it("the card's countdown and payment words follow the count and the state", () => {
    const tomorrow = text(render(h(OrderCard, { order: order({ eventStartDate: new Date("2026-12-04T00:00:00Z"), eventEndDate: new Date("2026-12-04T00:00:00Z"), paymentStatus: "PAID" }), now: NOW, timeZone: "Asia/Kolkata", km: KM, canEdit: false, canDelete: false }), areaMessages(EN, ORDERS_NAMESPACES) as Messages));
    expect(tomorrow).toContain("Tomorrow");
    expect(tomorrow).toContain("1 day");
    expect(tomorrow).toContain("Paid in full");
    const unpaid = text(render(h(OrderListCells, { order: order({ paymentStatus: "UNPAID", events: [] }), now: NOW, timeZone: "Asia/Kolkata", km: KM }), areaMessages(EN, ORDERS_NAMESPACES) as Messages));
    expect(unpaid).toContain("Unpaid");
    expect(unpaid).toContain("Multi Order");
    expect(unpaid).toContain("Not Started");
  });

  it("the row and the card show the kitchen's stage while the kitchen has the order, and only then (#135)", () => {
    const menu = { status: "FINAL_LOCKED", currentVersion: 1, kitchenProductionStatus: "IN_PREPARATION" };
    for (const [status, shown] of [["SENT_TO_KITCHEN", true], ["COMPLETED", false], ["APPROVED", false]] as const) {
      const o = order({ status, events: [{ menuSelection: menu }] });
      const messages = areaMessages(EN, ORDERS_NAMESPACES) as Messages;
      expect(text(render(h(OrderListCells, { order: o, now: NOW, timeZone: "Asia/Kolkata", km: KM }), messages)).includes("In Preparation"), status).toBe(shown);
      expect(text(render(h(OrderCard, { order: o, now: NOW, timeZone: "Asia/Kolkata", km: KM, canEdit: true, canDelete: true }), messages)).includes("In Preparation"), status).toBe(shown);
    }
  });

  it("the filter bar's placeholders and labels come from orders.list", () => {
    const html = render(h(OrdersFilterBar, { eventTypes: [{ id: "evt", name: "Wedding" }] }), areaMessages(EN, ORDERS_NAMESPACES) as Messages);
    expect(text(html)).toContain("All Status");
    expect(html).toContain('aria-label="Order status filter"');
    const hi = render(h(OrdersFilterBar, { eventTypes: [] }), areaMessages(withOverrides({ "orders.list.filters.allStatus": "सभी स्थिति" }), ORDERS_NAMESPACES) as Messages, "hi");
    expect(text(hi)).toContain("सभी स्थिति");
  });
});
