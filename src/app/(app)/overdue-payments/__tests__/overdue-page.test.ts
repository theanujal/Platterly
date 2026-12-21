import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { INVOICES_NAMESPACES } from "../../invoices/invoices-namespaces";
import { OverdueCard, OverdueListCells, OverdueTiles, type OverdueRow } from "../_components/overdue-list-items";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
const INVOICES = EN.invoices as Record<string, Record<string, unknown>>;

/** Stand-in Hindi for the Finance words: "हि·<key>" plus ICU arguments; the plural keeps its shape so the count still picks a branch. */
function fakeHindi(node: unknown, path = ""): unknown {
  if (typeof node === "string") {
    if (node.includes(", plural,")) return `{count, plural, one {हि·${path}.one {n}} other {हि·${path}.other {n}}}`;
    return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, path ? `${path}.${k}` : k)]));
}
const HI: Messages = { ...EN, invoices: { ...INVOICES, overdue: fakeHindi(INVOICES.overdue, "overdue"), list: fakeHindi(INVOICES.list, "list") } as Record<string, unknown> };
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);

const render = (el: React.ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(messages, INVOICES_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** English Finance words still shown (text and aria-labels; fake markers removed; ICU sentences skipped). */
const englishLeft = (html: string) => {
  const shown = (text(html) + " " + [...html.matchAll(/aria-label="([^"]*)"/g)].map((m) => m[1]).join(" ")).replace(/हि·[\w.]+/g, " ");
  return [...leaves(INVOICES.overdue), ...leaves(INVOICES.list)].filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const row = (over: Partial<OverdueRow> = {}): OverdueRow => ({
  id: "o1",
  orderNumber: "L2I-06",
  customer: { name: "Anita Rao", phone: "+919800000301" },
  venue: "Lakeview Hall",
  eventEndDate: new Date("2026-12-21T00:00:00Z"),
  eventType: { name: "Birthday Test event" },
  daysOverdue: 1,
  total: 18000,
  paid: 0,
  balance: 18000,
  ...over,
});
const ROWS = [row(), row({ id: "o2", orderNumber: null, daysOverdue: 12, eventEndDate: new Date("2026-12-10T00:00:00Z"), paid: 10000, total: 59000, balance: 49000, venue: null, eventType: null })];
const both = (r: OverdueRow) => h("div", null, h(OverdueCard, { r, canRecord: true, canOpenOrders: true }), h("table", null, h("tbody", null, h("tr", null, h(OverdueListCells, { r, canRecord: true })))));

describe("Finance (overdue payments) text (L2 area 8, Task 5)", () => {
  describe("English stays as it is today", () => {
    for (const r of ROWS) it(`card and row: ${r.daysOverdue} day(s), order ${r.orderNumber ?? "with no number"}`, () => expect(render(both(r))).toMatchSnapshot());
    it("tiles with no rows and with 2 rows", () => {
      expect(render(h(OverdueTiles, { rows: [] }))).toMatchSnapshot("empty");
      expect(render(h(OverdueTiles, { rows: ROWS }))).toMatchSnapshot("two");
      expect(text(render(h(OverdueTiles, { rows: ROWS })))).toContain("12 days overdue");
      expect(text(render(h(OverdueTiles, { rows: [row()] })))).toContain("1 day overdue");
    });
  });

  describe("Hindi comes from the keys", () => {
    for (const r of ROWS)
      it(`card and row: ${r.daysOverdue} day(s)`, () => {
        const html = render(both(r), HI, "hi");
        expect(englishLeft(html)).toEqual([]);
        expect(html).toContain(r.daysOverdue === 1 ? "हि·overdue.days.one 1" : "हि·overdue.days.other 12");
        for (const kept of ["Anita Rao", "+919800000301", ...(r.eventType ? ["Birthday Test event"] : []), ...(r.venue ? [r.venue] : [])]) expect(html).toContain(kept);
        expect(html).not.toMatch(/Dec 2026/);
        expect(html).toContain(new Date(r.eventEndDate).toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }));
      });
    it("tiles", () => {
      const html = render(h("div", null, h(OverdueTiles, { rows: [] }), h(OverdueTiles, { rows: ROWS })), HI, "hi");
      expect(englishLeft(html)).toEqual([]);
      expect(html).toContain("हि·overdue.days.other 12");
    });
  });
});
