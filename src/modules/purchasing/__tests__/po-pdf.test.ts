import { describe, it, expect } from "vitest";
import { poPricing, renderPurchaseOrderPdf, type PoPdfSource } from "../po-pdf";
import { pdfTextLines } from "../../../../packages/contract/__tests__/pdf-text";

const base = (over: Partial<PoPdfSource> = {}): PoPdfSource => ({
  businessName: "Annapoorna Caterers",
  number: "PO-0007",
  status: "ORDERED",
  createdAt: new Date("2026-10-10T08:00:00Z"),
  orderedAt: new Date("2026-10-11T08:00:00Z"),
  expectedDate: new Date("2026-10-15T00:00:00Z"),
  notes: "Deliver before 7 am.",
  supplier: { name: "Sujatha Meat Shop", contactPerson: "Ravi", phone: "+919800000001", email: "ravi@example.test", address: "12 Market Road, Pune", gstin: "27ABCDE1234F1Z5" },
  lines: [
    { name: "Mutton (Bone-in)", unit: "kg", quantity: 33, receivedQuantity: 0, unitCost: 0 },
    { name: "Chicken (Boneless)", unit: "kg", quantity: 10.5, receivedQuantity: 0, unitCost: 0 },
  ],
  ...over,
});

const text = (po: PoPdfSource) => Buffer.from(renderPurchaseOrderPdf(po)).toString("latin1");
const pages = (pdf: string) => (pdf.match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
const LETTER = /\/MediaBox \[0 0 612\. 792\.\]/;
const A4 = /\/MediaBox \[0 0 595\.27/;
/** A drawn line's distance from the page's foot (PDF counts up from the bottom), and from its left edge. */
const at = (line: string) => line.match(/@(-?[\d.]+),(-?[\d.]+)/)!.slice(1).map(Number);

describe("purchase order PDF", () => {
  it("prints on Letter in the US and Canada, A4 elsewhere and when the country is missing, the footer on the page", () => {
    expect(text(base({ countryCode: "US" }))).toMatch(LETTER);
    expect(text(base({ countryCode: "CA" }))).toMatch(LETTER);
    for (const countryCode of ["GB", "AU", "IN", null]) expect(text(base({ countryCode }))).toMatch(A4);
    const footer = (countryCode: string) => at(pdfTextLines(renderPurchaseOrderPdf(base({ countryCode }))).find((l) => l.includes("Page 1 of 1"))!);
    const [usX, usY] = footer("US");
    expect(usY).toBeGreaterThan(10);
    expect(usX).toBeCloseTo(footer("IN")[0] + 17, 0); // right-aligned to Letter's own margin: the page is 17 pt wider
  });

  // Worldwide step 0: India's purchase order locked as it is today (Rs., Indian grouping, dates, A4 positions).
  it("India lock: every line of a priced, part-received order is unchanged", () => {
    const lines = [{ name: "Basmati Rice", unit: "kg", quantity: 120, receivedQuantity: 40, unitCost: 1234.5 }, { name: "Ghee", unit: "ltr", quantity: 15.5, receivedQuantity: 0, unitCost: 650 }];
    expect(pdfTextLines(renderPurchaseOrderPdf(base({ status: "PARTIALLY_RECEIVED", lines })))).toMatchSnapshot();
  });

  it("prints an order raised in dollars with dollars (W4)", () => {
    const pdf = text(base({ currency: "USD", lines: [{ name: "Rice", unit: "lb", quantity: 100, receivedQuantity: 0, unitCost: 1250 }] }));
    expect(pdf).toContain("$1,250.00");
    expect(pdf).toContain("Order total: $125,000.00");
    expect(pdf).not.toContain("Rs.");
  });

  it("prints the units used abroad (W5)", () => {
    const pdf = text(base({ status: "PARTIALLY_RECEIVED", currency: "USD", lines: [{ name: "Vanilla", unit: "fl oz", quantity: 2.5, receivedQuantity: 0, unitCost: 4 }, { name: "Flour", unit: "lb", quantity: 40, receivedQuantity: 2.5, unitCost: 1 }] }));
    for (const needle of ["2.5 fl oz", "40 lb", "2.5 lb"]) expect(pdf, needle).toContain(needle);
  });

  it("is a PDF with the branding, number, date, status, supplier, items, quantities, units and notes", () => {
    const pdf = text(base());
    expect(pdf.startsWith("%PDF")).toBe(true);
    for (const needle of ["Annapoorna Caterers", "Purchase Order", "PO-0007", "10 Oct 2026", "Ordered", "Sujatha Meat Shop", "ravi@example.test", "12 Market Road", "27ABCDE1234F1Z5", "Mutton \\(Bone-in\\)", "33 kg", "10.5 kg", "Deliver before 7 am.", "Powered by", "Platterly"]) {
      expect(pdf, needle).toContain(needle);
    }
  });

  it("an unpriced order shows no money at all: no Rs. 0.00, no total, and says so", () => {
    const pdf = text(base());
    expect(pdf).not.toMatch(/Rs\. ?0\.00/);
    expect(pdf).not.toContain("Unit cost");
    expect(pdf).not.toContain("Order total");
    expect(pdf).toContain("Not yet priced");
  });

  it("a fully priced order shows each saved unit cost and amount and the total", () => {
    const pdf = text(base({ lines: [{ name: "Rice", unit: "kg", quantity: 20, receivedQuantity: 0, unitCost: 55.5 }, { name: "Dal", unit: "kg", quantity: 4, receivedQuantity: 0, unitCost: 120 }] }));
    for (const needle of ["Rs. 55.50", "Rs. 1,110.00", "Rs. 120.00", "Rs. 480.00", "Order total: Rs. 1,590.00"]) expect(pdf, needle).toContain(needle);
  });

  it("a part-priced order marks the unpriced lines 'Not priced' and shows no total", () => {
    const lines = [{ name: "Rice", unit: "kg", quantity: 20, receivedQuantity: 0, unitCost: 55 }, { name: "Dal", unit: "kg", quantity: 4, receivedQuantity: 0, unitCost: 0 }];
    const pdf = text(base({ lines }));
    expect(poPricing(lines)).toMatchObject({ anyPriced: true, allPriced: false, total: null });
    expect(pdf).toContain("Not priced");
    expect(pdf).toContain("Total not shown");
    expect(pdf).not.toContain("Order total");
    expect(pdf).not.toMatch(/Rs\. ?0\.00/);
  });

  it("the status is the order's own, and received quantities appear once something has arrived", () => {
    const lines = [{ name: "Rice", unit: "kg", quantity: 20, receivedQuantity: 8, unitCost: 0 }];
    expect(text(base({ status: "DRAFT", orderedAt: null, lines }))).not.toContain("Received");
    const partly = text(base({ status: "PARTIALLY_RECEIVED", lines }));
    expect(partly).toContain("Partly received");
    expect(partly).toContain("Received");
    expect(partly).toContain("8 kg");
    expect(text(base({ status: "DRAFT", orderedAt: null }))).toContain("Draft");
    expect(text(base({ status: "CANCELLED" }))).toContain("Cancelled");
    expect(text(base({ status: "RECEIVED", lines }))).toContain("Received");
  });

  it("many lines and very long names flow onto more pages without losing a line, with a footer on each page", () => {
    const lines = Array.from({ length: 70 }, (_, i) => ({ name: `Item ${i + 1} ${"extra-long-ingredient-name ".repeat(5)}`.trim(), unit: "kg", quantity: i + 1, receivedQuantity: 0, unitCost: 0 }));
    const pdf = text(base({ lines, notes: "N ".repeat(600) }));
    expect(pages(pdf)).toBeGreaterThan(1);
    expect(pdf).toContain("Item 1 ");
    expect(pdf).toContain("Item 70 ");
    expect(pdf).toContain(`Page ${pages(pdf)} of ${pages(pdf)}`);
  });

  it("works without optional details (no contact, notes or dates)", () => {
    const pdf = text(base({ notes: null, orderedAt: null, expectedDate: null, supplier: { name: "Plain Supplier", contactPerson: null, phone: null, email: null, address: null, gstin: null } }));
    expect(pdf).toContain("Plain Supplier");
    expect(pdf).not.toContain("NOTES");
    expect(pdf).not.toContain("Expected:");
  });
});

describe("purchase order PDF dates in the kitchen's zone (W3)", () => {
  it("prints when it was made and ordered on the kitchen's day, and the expected day as stored", () => {
    const po = base({ createdAt: new Date("2026-10-10T20:00:00Z"), orderedAt: new Date("2026-10-11T20:00:00Z") }); // 01:30 next day in India, 16:00 same day in New York
    const lines = (zone?: string) => pdfTextLines(renderPurchaseOrderPdf(po, zone)).join("\n");
    expect(lines()).toContain("11 Oct 2026");
    expect(lines("America/New_York")).toMatch(/Date:[\s\S]*10 Oct 2026/);
    expect(lines("America/New_York")).toContain("15 Oct 2026");
  });
});
