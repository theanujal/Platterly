import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import type { InvoiceDisplayStatus } from "@/modules/invoices/invoice-status";
import { INVOICES_NAMESPACES } from "../invoices-namespaces";
import { InvoiceCard, InvoiceListCells, type InvoiceListItem } from "../_components/invoice-list-items";
import { InvoiceStatusBadge, InvoiceTypeBadge } from "../_components/invoice-badges";
import { InvoiceHeaderActions } from "../_components/invoice-actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

/** A stand-in Hindi `invoices` catalog: every leaf becomes "हि·<key>" plus its ICU arguments, so any English left is hard-coded. */
function fakeHindi(node: unknown, path = ""): unknown {
  if (typeof node === "string") return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, path ? `${path}.${k}` : k)]));
}
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const HI: Messages = { ...EN, invoices: fakeHindi(EN.invoices) as Record<string, unknown> };

const render = (el: React.ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(messages, INVOICES_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** English from the `invoices` catalog still on screen (fake markers removed first; ICU sentences skipped). */
const englishLeft = (html: string) => {
  const shown = text(html).replace(/हि·[\w.]+/g, " ");
  return leaves(EN.invoices).filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const base: InvoiceListItem = { number: "L2I-INV-03", type: "INVOICE", customerName: "Anita Rao", total: 40000, paid: 0, dueDate: new Date("2026-12-27T00:00:00Z"), order: { orderNumber: "L2I-03", venue: "Lakeview Hall" } };
const CASES: [string, InvoiceListItem, InvoiceDisplayStatus][] = [
  ["unpaid", base, "SENT"],
  ["part-paid", { ...base, paid: 20000 }, "PARTIALLY_PAID"],
  ["receipt", { ...base, number: "L2I-RCT-01", type: "RECEIPT", total: 20000, paid: 20000, dueDate: null }, "PAID"],
  ["no due date, no order number", { ...base, dueDate: null, order: { orderNumber: null, venue: null } }, "DRAFT"],
];
const cells = (item: InvoiceListItem, status: InvoiceDisplayStatus) => h("table", null, h("tbody", null, h("tr", null, h(InvoiceListCells, { invoice: item, status }))));
const STATUSES: InvoiceDisplayStatus[] = ["DRAFT", "SENT", "PARTIALLY_PAID", "PAID", "OVERDUE", "CANCELLED"];
const actions = (type: "INVOICE" | "RECEIPT") => h(InvoiceHeaderActions, { invoiceId: "i1", type, canSend: true, canCancel: true, cancellable: true });

describe("invoice list and header text (L2 area 8, Task 3)", () => {
  describe("English stays as it is today", () => {
    for (const [name, item, status] of CASES) {
      it(`card and list row: ${name}`, () => {
        expect(render(h(InvoiceCard, { invoice: item, status }))).toMatchSnapshot("card");
        expect(render(cells(item, status))).toMatchSnapshot("row");
      });
    }
    it("the 6 status badges and 2 type badges", () => {
      expect(STATUSES.map((s) => text(render(h(InvoiceStatusBadge, { status: s }))).trim())).toEqual(["Draft", "Sent", "Partially Paid", "Paid", "Overdue", "Cancelled"]);
      expect(text(render(h(InvoiceTypeBadge, { type: "INVOICE" }))).trim()).toBe("Invoice");
      expect(text(render(h(InvoiceTypeBadge, { type: "RECEIPT" }))).trim()).toBe("Receipt");
    });
    it("the header actions for an invoice and a receipt", () => {
      expect(render(actions("INVOICE"))).toMatchSnapshot();
      expect(render(actions("RECEIPT"))).toMatchSnapshot();
    });
    it("the header subtitle with and without an order number", () => {
      const t = createTranslator({ locale: "en", messages: en as never, namespace: "invoices.detail" as never }) as unknown as (k: string, v?: Record<string, string>) => string;
      expect(t("for", { order: "L2I-03", customer: "Anita Rao" })).toBe("For L2I-03 · Anita Rao");
      expect(t("for", { order: t("thisOrder"), customer: "Anita Rao" })).toBe("For this order · Anita Rao");
    });
  });

  describe("Hindi comes from the keys", () => {
    for (const [name, item, status] of CASES) {
      it(`card and list row: ${name}`, () => {
        const html = render(h("div", null, h(InvoiceCard, { invoice: item, status }), cells(item, status)), HI, "hi");
        expect(englishLeft(html)).toEqual([]);
        for (const kept of [item.number, item.customerName]) expect(html).toContain(kept);
        if (item.order.venue) expect(html).toContain(item.order.venue);
        if (item.order.orderNumber) expect(html).toContain(item.order.orderNumber);
        if (item.dueDate && item.type === "INVOICE") expect(html).not.toContain("Dec 2026");
      });
    }
    it("the badges and the header actions", () => {
      const html = render(h("div", null, ...STATUSES.map((s) => h(InvoiceStatusBadge, { status: s, key: s })), h(InvoiceTypeBadge, { type: "INVOICE" }), h(InvoiceTypeBadge, { type: "RECEIPT" }), actions("INVOICE"), actions("RECEIPT")), HI, "hi");
      expect(englishLeft(html)).toEqual([]);
      expect(html).toContain("हि·status.PARTIALLY_PAID");
      expect(html).toContain("हि·type.RECEIPT");
    });
  });
});
