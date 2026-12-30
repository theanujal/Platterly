import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { pdfTextLines } from "../../../../packages/contract/__tests__/pdf-text";
import { buildInvoiceDocument, type DocumentSource } from "../invoice-document";
import { money, moneyPdf } from "@platterly/contract/money";
import { longDate, percent } from "../invoice-format";

// The old rupee helpers, now money() itself (W4 Task 7); the snapshot stays as it was.
const inr = (n: unknown) => money(n, "INR", "en-IN");
const inrUpTo2 = (n: number) => money(n, "INR", "en-IN", "upTo2");
const inrPdf = (n: unknown) => moneyPdf(n, "INR", "en-IN");
import { renderInvoicePdf } from "../invoice-pdf";
import { InvoicePaper } from "@/app/(app)/invoices/_components/invoice-paper";

// Worldwide step 0: India's invoices, receipts and their PDFs, locked exactly as they are today. Any change to wording, amounts, the rupee sign, Indian digit
// grouping, GST lines, dates or PDF layout fails here. Worldwide work must keep these green; only a deliberate India change may update the snapshots.

const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

const source = (over: Partial<DocumentSource> = {}): DocumentSource => ({
  type: "INVOICE",
  number: "INV-0042",
  status: "PARTIALLY_PAID",
  issueDate: new Date("2026-11-25T00:00:00Z"),
  dueDate: new Date("2026-12-31T00:00:00Z"),
  customerName: "Meera Iyer",
  customerPhone: "+919876543210",
  customerAddress: "14, Residency Road, Bengaluru",
  businessName: "Annapoorna Caterers",
  businessAddress: "1 MG Road, Bengaluru 560001",
  businessGstNumber: "29ABCDE1234F1Z5",
  gstEnabled: true,
  gstType: "CGST_SGST",
  gstRate: 5,
  taxableValue: 123456.5,
  cgst: 3086.41,
  sgst: 3086.41,
  igst: 0,
  total: 129629.32,
  terms: "Pay within 7 days.",
  notes: "Thank you for your order.",
  items: [
    { description: "Wedding dinner (Gold Veg)", detail: "Dinner, 16 Dec 2026", hsnSac: "996334", quantity: 250, rate: 450, amount: 112500 },
    { description: "Live chaat counter", detail: null, hsnSac: "996334", quantity: 1, rate: 10956.5, amount: 10956.5 },
  ],
  order: {
    orderNumber: "ORD-0107",
    total: 129629.32,
    discount: 1500,
    eventStartDate: new Date("2026-12-16T00:00:00Z"),
    eventEndDate: new Date("2026-12-17T00:00:00Z"),
    venue: "Taj Hall, Bengaluru",
    totalParticipants: 260,
    adultCount: 250,
    childBelow5Count: 4,
    child5To10Count: 6,
    eventType: { name: "Wedding" },
    mealPlanEntries: [
      {
        menu: { name: "Gold Veg" },
        items: [
          { name: "Paneer Tikka", itemType: "MENU_ITEM", isExtra: false, menuItem: { categories: [{ category: { name: "Starters" } }] } },
          { name: "Dal Makhani", itemType: "MENU_ITEM", isExtra: false, menuItem: { categories: [{ category: { name: "Main Course" } }] } },
          { name: "Gulab Jamun", itemType: "MENU_ITEM", isExtra: true, menuItem: { categories: [{ category: { name: "Desserts" } }] } },
          { name: "Chaat Counter", itemType: "ADD_ON", isExtra: false, menuItem: null },
        ],
      },
    ],
  },
  ...over,
});

const CASES: [string, DocumentSource, number][] = [
  ["invoice, CGST + SGST, part paid", source(), 50000],
  ["invoice, IGST", source({ number: "INV-0043", status: "SENT", gstType: "IGST", gstRate: 18, cgst: 0, sgst: 0, igst: 22222.17, total: 145678.67 }), 0],
  ["invoice, no GST, paid", source({ number: "INV-0044", status: "PAID", gstEnabled: false, businessGstNumber: null, gstRate: 0, cgst: 0, sgst: 0, total: 123456.5 }), 123456.5],
  ["receipt", source({ type: "RECEIPT", number: "RCT-0009", status: "PAID", total: 50000 }), 50000],
];

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-20T06:30:00Z"));
});
afterAll(() => vi.useRealTimers());

describe("India lock: invoice and receipt", () => {
  it("the money and date helpers print exactly today's Indian format", () => {
    expect(inr(1234567.5)).toBe("₹12,34,567.50");
    expect(inr(0)).toBe("₹0.00");
    expect(inrUpTo2(1234567.5)).toBe("₹12,34,567.5");
    expect(inrUpTo2(100)).toBe("₹100");
    expect(inrPdf(1234567.5)).toBe("Rs. 12,34,567.50");
    expect(percent(12.345)).toBe("12.3%");
    expect(percent(null)).toBe("—");
    expect(longDate(new Date("2026-12-16T00:00:00Z"))).toBe("16 Dec 2026");
    expect(longDate(new Date("2026-12-16T20:00:00Z"))).toBe("17 Dec 2026");
  });

  for (const [name, src, paid] of CASES) {
    it(`${name}: the document, the PDF text and the invoice page text are unchanged`, () => {
      const doc = buildInvoiceDocument(src, paid);
      expect(doc).toMatchSnapshot("document");
      expect(pdfTextLines(renderInvoicePdf(doc))).toMatchSnapshot("pdf");
      expect(text(renderToStaticMarkup(h(InvoicePaper, { doc })))).toMatchSnapshot("page");
    });
  }
});

describe("paper and address abroad (W7)", () => {
  it("a US invoice prints on Letter, each address line on its own line, the footer on the page; A4 is the default", () => {
    const doc = buildInvoiceDocument(source({ businessAddress: "1 Main St\nAustin, TX 78701" }), 0);
    const letter = renderInvoicePdf(doc, "America/Chicago", "letter");
    expect(Buffer.from(letter).toString("latin1")).toMatch(/\/MediaBox \[0 0 612\. 792\.\]/);
    expect(Buffer.from(renderInvoicePdf(doc)).toString("latin1")).toMatch(/\/MediaBox \[0 0 595\.27/);
    // jsPDF draws the second line with T* ("next line"), which pdfTextLines does not read, so the raw text is checked.
    expect(Buffer.from(letter).toString("latin1")).toContain("(1 Main St) Tj\nT* (Austin, TX 78701) Tj");
    const footer = pdfTextLines(letter).find((l) => l.endsWith("Platterly"))!;
    expect(Number(footer.match(/@-?[\d.]+,(-?[\d.]+)/)![1])).toBeGreaterThan(10);
  });
});
