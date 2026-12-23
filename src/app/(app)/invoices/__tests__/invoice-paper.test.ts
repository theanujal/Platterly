import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { createTranslator } from "use-intl";
import { describe, expect, it } from "vitest";
import en from "../../../../../packages/messages/en.json";
import type { Translate } from "@/lib/errors";
import { buildInvoiceDocument, type DocumentSource } from "@/modules/invoices/invoice-document";
import { InvoicePaper } from "../_components/invoice-paper";
import { renderInvoicePdf } from "@/modules/invoices/invoice-pdf";
import { pdfTextLines } from "../../../../../packages/contract/__tests__/pdf-text";

const PAPER = (en as unknown as { invoices: { paper: Record<string, unknown> } }).invoices.paper;

/** A stand-in Hindi `invoices.paper` catalog: every leaf becomes "हि·<key>" plus its ICU arguments, so any English left is hard-coded. */
function fakeHindi(node: unknown, path = ""): unknown {
  if (typeof node === "string") return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, path ? `${path}.${k}` : k)]));
}
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const tHi = createTranslator({ locale: "hi", messages: { invoices: { paper: fakeHindi(PAPER) } } as never, namespace: "invoices.paper" as never }) as unknown as Translate;

const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
/** English words of the paper catalog still on the page (fake markers removed; ICU sentences skipped). */
const englishLeft = (html: string) => {
  const shown = text(html).replace(/हि·[\w.]+/g, " ");
  return leaves(PAPER).filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const source = (over: Partial<DocumentSource> = {}): DocumentSource => ({
  type: "INVOICE",
  number: "L2I-INV-01",
  status: "SENT",
  issueDate: new Date("2026-12-20T00:00:00Z"),
  dueDate: new Date("2027-01-06T00:00:00Z"),
  customerName: "Anita Rao",
  customerPhone: "+919800000301",
  customerAddress: "4 Park Street, Kochi",
  businessName: "FRAGEN Kitchen",
  businessAddress: "12 MG Road, Kochi",
  businessGstNumber: "32ABCDE1234F1Z5",
  gstEnabled: true,
  gstType: "CGST_SGST",
  gstRate: 5,
  taxableValue: 50000,
  cgst: 1250,
  sgst: 1250,
  igst: 0,
  total: 52500,
  terms: "50% advance to confirm.\nBalance on the event day.",
  notes: "Please pay the balance before the event.",
  items: [
    { description: "Lunch buffet", detail: "100 guests", hsnSac: "996334", quantity: 100, rate: 500, amount: 50000 },
    { description: "Transportation", detail: null, hsnSac: "996601", quantity: 1, rate: 5000, amount: 5000 },
  ],
  order: {
    orderNumber: "L2I-01",
    total: 52500,
    discount: 2500,
    eventStartDate: new Date("2027-01-10T00:00:00Z"),
    eventEndDate: new Date("2027-01-11T00:00:00Z"),
    venue: "Lakeview Hall",
    totalParticipants: 82,
    adultCount: 50,
    childBelow5Count: 12,
    child5To10Count: 20,
    eventType: { name: "Birthday Test event" },
    mealPlanEntries: [{ menu: { name: "Gold Veg" }, items: [{ name: "Paneer Tikka", itemType: "MENU_ITEM", isExtra: false, menuItem: { categories: [{ category: { name: "Starters" } }] } }] }],
  },
  ...over,
});
const NOW = new Date("2026-12-22T06:30:00Z");
const CASES: [string, DocumentSource, number][] = [
  ["invoice: CGST + SGST, discount, notes, terms, part paid", source({ status: "PARTIALLY_PAID" }), 20000],
  ["invoice: IGST, overdue", source({ number: "L2I-INV-05", gstType: "IGST", gstRate: 18, cgst: 0, sgst: 0, igst: 9000, total: 59000, dueDate: new Date("2026-12-17T00:00:00Z"), order: { ...source().order, discount: 0, eventEndDate: new Date("2027-01-10T00:00:00Z") } }), 10000],
  ["receipt", source({ type: "RECEIPT", number: "L2I-RCT-01", status: "PAID", total: 20000, gstEnabled: false, notes: null, terms: null }), 20000],
];
const paper = (doc: ReturnType<typeof buildInvoiceDocument>, hi = false) => renderToStaticMarkup(h(InvoicePaper, hi ? { doc, t: tHi, locale: "hi" } : { doc }));

describe("invoice paper text (L2 area 8, Task 4)", () => {
  for (const [name, src, paid] of CASES) {
    it(`English stays as it is today: ${name}`, () => {
      expect(paper(buildInvoiceDocument(src, paid, NOW))).toMatchSnapshot();
    });
    it(`Hindi words come from the keys, typed text unchanged: ${name}`, () => {
      const html = paper(buildInvoiceDocument(src, paid, NOW), true);
      expect(englishLeft(html)).toEqual([]);
      for (const kept of ["FRAGEN Kitchen", "12 MG Road, Kochi", "Anita Rao", "+919800000301", "Lakeview Hall", "Birthday Test event", "Lunch buffet", "100 guests", src.number]) expect(html).toContain(kept);
      if (src.notes) expect(html).toContain(src.notes);
      expect(html).toContain("Starters");
      expect(html).toContain("Gold Veg");
      expect(html).not.toMatch(/(Dec|Jan) 20(26|27)/);
    });
  }

  it("Hindi drops the letter spacing and wraps the event cells instead of cutting them (Task 8)", () => {
    const html = paper(buildInvoiceDocument(CASES[1][1], CASES[1][2], NOW), true);
    expect(html).not.toContain("tracking-[0.25em]");
    expect(html).not.toMatch(/class="truncate text-base/);
    expect(html).toContain('class="break-words text-base font-medium"');
    // The status badge may drop under its label instead of being cut (Sharath's ta screenshot).
    expect(html).toContain('class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"');
    expect(paper(buildInvoiceDocument(CASES[1][1], CASES[1][2], NOW))).not.toContain("flex-wrap items-center gap-x-3");
  });

  it("the customer's link page passes no translator, so its paper stays English", () => {
    const page = readFileSync(join(__dirname, "../../../invoice/[token]/page.tsx"), "utf8");
    expect(page).toContain("<InvoicePaper doc={buildInvoiceDocument(invoice, paid)} timeZone={timeZone} />");
  });
});

describe("invoice paper and PDF in the invoice's own currency (W4 Task 4)", () => {
  const usd = buildInvoiceDocument(source({ currency: "USD", gstEnabled: false }), 0, NOW);
  it("a USD invoice prints dollars on the page, never rupees", () => {
    const shown = text(paper(usd));
    expect(usd.currency).toBe("USD");
    expect(shown).toContain("$52,500.00");
    expect(shown).toContain("$500.00");
    expect(shown).not.toMatch(/₹|Rs\./);
  });
  it("and on the PDF", () => {
    const lines = pdfTextLines(renderInvoicePdf(usd)).join("\n");
    expect(lines).toContain("$52,500.00");
    expect(lines).not.toMatch(/₹|Rs\./);
  });
  it("an old invoice with no currency reads INR, as before", () => {
    const old = buildInvoiceDocument(source(), 0, NOW);
    expect(old.currency).toBe("INR");
    expect(text(paper(old))).toContain("₹52,500.00");
  });
});
