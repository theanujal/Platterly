import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import hi from "../../../../../../packages/messages/hi.json";
import { areaMessages } from "@/i18n/client-messages";
import { money } from "@platterly/contract/money";
import { longDate } from "@/modules/invoices/invoice-format";

const inr = (n: unknown) => money(n, "INR", "en-IN");
import { OrderPriceLinesProvider, type OrderPriceLine } from "@/modules/orders/live-total";
import { INVOICES_NAMESPACES } from "../../invoices-namespaces";
import { ORDERS_NAMESPACES } from "../../../orders/orders-namespaces";
import { PaymentsPanel, RecordPaymentDialog, type PaymentRowData } from "../payments-panel";
import { CreateInvoiceButton, InvoiceTaxSwitch, OpenInvoiceLink } from "../invoice-actions";
import type { InvoiceTaxChoice } from "@/modules/invoices/invoice";
import { DraftPaymentsPanel } from "../../../orders/_components/draft-payments-panel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/orders/x", useSearchParams: () => new URLSearchParams() }));
// Dialogs and selects open in a portal, which renders nothing on the server: show their contents in place, always open.
vi.mock("@/components/ui/dialog", async () => {
  const { createElement: el } = await import("react");
  const box = (tag: string) => ({ children }: { children?: React.ReactNode }) => el(tag, null, children);
  return { Dialog: box("section"), DialogContent: box("div"), DialogHeader: box("header"), DialogTitle: box("h2"), DialogDescription: box("p"), DialogFooter: box("footer") };
});
vi.mock("@/components/ui/select", async () => {
  const { createElement: el } = await import("react");
  const box = ({ children }: { children?: React.ReactNode }) => el("div", null, children);
  return { Select: box, SelectContent: box, SelectValue: () => null, SelectTrigger: ({ id, children }: { id?: string; children?: React.ReactNode }) => el("div", { id }, children), SelectItem: ({ value, children }: { value: string; children?: React.ReactNode }) => el("span", { "data-value": value }, children) };
});

// The Record Payment dialog defaults "Date received" to today: pin the day the snapshots were written (22 Dec in both UTC and India).
beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T06:00:00Z"));
});
afterAll(() => vi.useRealTimers());

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
const HI_CATALOG = hi as unknown as Messages;

/** A stand-in Hindi `payments` catalog: every leaf becomes "हि·<key>" plus its ICU arguments, so any English left in the markup is hard-coded. */
function fakeHindi(node: unknown, path = ""): unknown {
  if (typeof node === "string") return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, path ? `${path}.${k}` : k)]));
}
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const HI_ORDERS = structuredClone(EN.orders) as { form: Record<string, unknown> };
HI_ORDERS.form.payments = (HI_CATALOG.orders as { form: Record<string, unknown> }).form.payments;
const HI: Messages = { ...EN, orders: HI_ORDERS, paymentType: HI_CATALOG.paymentType, paymentMethod: HI_CATALOG.paymentMethod, payments: fakeHindi(EN.payments ?? {}) as Record<string, unknown> };

const render = (el: React.ReactElement, messages: Messages, namespaces: readonly string[], locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(messages, namespaces) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
/** English from the `payments` catalog that is still on screen (short words like "Paid" are checked too; ICU sentences are skipped). */
const englishLeft = (html: string) => {
  const shown = (text(html) + " " + [...html.matchAll(/(?:aria-label|title|placeholder)="([^"]*)"/g)].map((m) => m[1]).join(" ")).replace(/हि·[\w.]+/g, " ");
  return leaves(EN.payments ?? {}).filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};
const icons = (html: string) => {
  const lines = html.slice(html.indexOf('data-testid="payment-summary-lines"'), html.indexOf("</dl>", html.indexOf('data-testid="payment-summary-lines"')));
  return [...lines.matchAll(/class="lucide lucide-([a-z-]+?)(?:-icon)?[ "]/g)].map((m) => m[1]);
};

const ROWS: PaymentRowData[] = [
  { id: "p1", amount: 5000, type: "PARTIAL", method: "UPI", source: "UPI_QR", status: "PENDING", receivedAt: "2026-12-21T00:00:00.000Z", reference: "UTR 123456789012", receipt: null },
  { id: "p2", amount: 20000, type: "ADVANCE", method: "UPI", source: "MANUAL", status: "CONFIRMED", receivedAt: "2026-12-18T00:00:00.000Z", reference: "UPI-778899", receipt: { id: "r1", number: "L2I-RCT-01" } },
  { id: "p3", amount: 3000, type: "PARTIAL", method: "CARD", source: "RAZORPAY", status: "FAILED", receivedAt: "2026-12-20T00:00:00.000Z", reference: null, receipt: null },
];
const panel = (lines: OrderPriceLine[] = []) =>
  h(OrderPriceLinesProvider, { value: lines, children: h(PaymentsPanel, { orderId: "o1", invoiceId: "i1", total: 40000, paid: 20000, balance: 20000, payments: ROWS, canRecord: true, canManage: true, recordBlocked: true, overdue: true }) });
const LINE_KINDS = ["meals", "meals", "children", "children", "transport", "other", "discount"] as const;
const linesWith = (labels: string[]): OrderPriceLine[] =>
  [...labels.map((label, i) => ({ label, amount: 1000 * (i + 1), icon: LINE_KINDS[i], negative: LINE_KINDS[i] === "discount" || undefined }) as OrderPriceLine), { label: labels.length > 0 && /[a-z]/i.test(labels[0]) ? "Decoration" : "सजावट", amount: 500 }];
const EN_LINES = linesWith(["Meals", "Extra dishes & add-ons", "Children below 5", "Children 5–10", "Transportation Cost", "Extra / Service Cost", "Discount"]);
const HI_LINES = linesWith(["भोजन", "अतिरिक्त व्यंजन", "5 से कम बच्चे", "5–10 बच्चे", "परिवहन लागत", "अतिरिक्त / सेवा लागत", "छूट"]);
const draft = () =>
  h(DraftPaymentsPanel, {
    total: 30000,
    payments: [
      { key: "k1", amount: 10000, type: "ADVANCE", method: "CASH", receivedAt: "2026-12-16", reference: "", sendReceipt: true },
      { key: "k2", amount: 2000, type: "PARTIAL", method: "BANK_TRANSFER", receivedAt: "2026-12-17", reference: "NEFT 4455", sendReceipt: false },
    ],
    onChange: () => {},
  });
const OLD_GST: InvoiceTaxChoice = { india: true, extra: false, on: true, net: 40000, total: 40000, lines: [], gst: { type: "CGST_SGST", rate: 5 } };
const NEW_GST: InvoiceTaxChoice = { ...OLD_GST, extra: true, total: 42000, lines: [{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 2.5 }] };
const SALES_TAX: InvoiceTaxChoice = { india: false, extra: true, on: true, net: 1000, total: 1082.5, lines: [{ name: "Sales tax", rate: 8.25 }], gst: null };
const orderPieces = (tax: InvoiceTaxChoice | null = OLD_GST) => h("div", null, h(CreateInvoiceButton, { orderId: "o1", tax, defaultDueDate: "2027-01-15" }), h(OpenInvoiceLink, { invoiceId: "i1", number: "L2I-INV-03" }));

describe("payment pieces text (L2 area 8, Task 2)", () => {
  describe("English stays as it is today", () => {
    it("the payments panel: summary, lines, rows, badges, blocked reason, both dialogs", () => {
      expect(render(panel(EN_LINES), EN, INVOICES_NAMESPACES)).toMatchSnapshot();
    });
    it("the Record Payment dialog on its own (Finance page)", () => {
      expect(render(h(RecordPaymentDialog, { open: true, onOpenChange: () => {}, orderId: "o1", balance: 1234, paid: 0, total: 5000 }), EN, INVOICES_NAMESPACES)).toMatchSnapshot();
    });
    it("the New Order page's draft panel", () => {
      expect(render(draft(), EN, ORDERS_NAMESPACES)).toMatchSnapshot();
    });
    it("Create Invoice (GST on), Download invoice and View link on the order page", () => {
      expect(render(orderPieces(), EN, ORDERS_NAMESPACES)).toMatchSnapshot();
    });
    it("longDate with or without 'en' is today's call", () => {
      expect(longDateOf(new Date("2026-12-16T00:00:00Z"))).toBe("16 Dec 2026");
      expect(longDateOf(new Date("2026-12-16T00:00:00Z"), "en")).toBe("16 Dec 2026");
    });
    it("the over-balance error and the link-ready notice read as today", () => {
      const t = createTranslator({ locale: "en", messages: en as never, namespace: "payments" as never }) as unknown as (k: string, v?: Record<string, string>) => string;
      expect(t("errors.overBalance", { amount: inr(1234) })).toBe("That is more than the balance of ₹1,234.00.");
      expect(t("notice.linkReady", { message: "Payment link ready.", amount: inr(500) })).toBe("Payment link ready. ₹500.00.");
    });
  });

  describe("Hindi comes from the keys", () => {
    it("the payments panel and its dialogs: no English left, typed text and amounts unchanged", () => {
      const html = render(panel(HI_LINES), HI, INVOICES_NAMESPACES, "hi");
      expect(englishLeft(html)).toEqual([]);
      expect(html).toContain("हि·summary.title");
      expect(html).toContain(String(HI_CATALOG.paymentType && (HI_CATALOG.paymentType as Record<string, string>).PARTIAL));
      expect(html).toContain((HI_CATALOG.paymentMethod as Record<string, string>).CARD);
      for (const kept of ["UTR 123456789012", "UPI-778899", "₹20,000.00", "₹5,000.00", "₹3,000.00", "₹40,000.00"]) expect(html).toContain(kept);
      expect(html).not.toMatch(/Dec 2026/);
    });
    it("the price lines keep their own icons when the labels are Hindi", () => {
      const want = ["utensils-crossed", "utensils-crossed", "users", "users", "truck", "star", "tag", "receipt"];
      expect(icons(render(panel(EN_LINES), EN, INVOICES_NAMESPACES))).toEqual(want);
      expect(icons(render(panel(HI_LINES), HI, INVOICES_NAMESPACES, "hi"))).toEqual(want);
    });
    it("the draft panel, Create Invoice and the invoice link on the order pages", () => {
      const html = render(h("div", null, draft(), orderPieces()), HI, ORDERS_NAMESPACES, "hi");
      expect(englishLeft(html)).toEqual([]);
      for (const kept of ["NEFT 4455", "L2I-INV-03", "₹10,000.00"]) expect(html).toContain(kept);
    });
    it("the Record Payment dialog on the Finance page", () => {
      const html = render(h(RecordPaymentDialog, { open: true, onOpenChange: () => {}, orderId: "o1", balance: 1234, paid: 0, total: 5000 }), HI, INVOICES_NAMESPACES, "hi");
      expect(englishLeft(html)).toEqual([]);
      expect(html).toContain("₹1,234.00");
    });
    it("longDate in Hindi has the Hindi month", () => {
      const d = new Date("2026-12-16T00:00:00Z");
      expect(longDateOf(d, "hi")).toBe(d.toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }));
      expect(longDateOf(d, "hi")).not.toContain("Dec");
    });
  });
});

const longDateOf = (d: Date, locale?: Locale) => (longDate as (d: Date, locale?: Locale) => string)(d, locale);

describe("tax on Create Invoice and on a draft (W6 Task 5)", () => {
  const create = (tax: InvoiceTaxChoice | null, messages = EN) => text(render(orderPieces(tax), messages, ORDERS_NAMESPACES));
  const draftTax = (tax: InvoiceTaxChoice, messages = EN) => text(render(h(InvoiceTaxSwitch, { invoiceId: "i1", tax }), messages, INVOICES_NAMESPACES));

  it("abroad there are no GST fields, only the switch and the invoice total", () => {
    const shown = create(SALES_TAX);
    expect(shown).toMatch(/Charge tax .*Sales tax 8\.25% \S*82\.50 Invoice total \S*1,082\.50/);
    expect(shown).not.toMatch(/GST|HSN|order total changes/);
  });
  it("a kitchen that charges no tax sees neither", () => {
    expect(create(null)).not.toMatch(/Charge|GST|Invoice total/);
  });
  it("a new India order says GST is on top and shows the total; one from before W6 keeps today's note", () => {
    expect(create(NEW_GST)).toMatch(/GST is added on top of your prices\. CGST 2\.5% ₹1,000\.00 SGST 2\.5% ₹1,000\.00 Invoice total ₹42,000\.00/);
    expect(create(OLD_GST)).toContain("Your prices include GST, so it is shown inside the total, not added on top.");
    expect(create(OLD_GST)).not.toContain("Invoice total");
  });
  it("the draft's dialog shows the new total before anything changes", () => {
    expect(draftTax(SALES_TAX)).toMatch(/Leave the tax out\? No tax on this invoice\. Invoice total \S*1,000\.00 The order total changes from \S*1,082\.50 to \S*1,000\.00\./);
    expect(draftTax({ ...SALES_TAX, on: false, total: 1000 })).toMatch(/Charge the tax\? Sales tax 8\.25% \S*82\.50 Invoice total \S*1,082\.50 The order total changes from \S*1,000\.00 to \S*1,082\.50\./);
    expect(draftTax(OLD_GST)).toContain("The total stays the same. The invoice shows no GST.");
  });
  it("Hindi leaves no English behind", () => {
    for (const tax of [OLD_GST, NEW_GST, SALES_TAX]) {
      expect(englishLeft(render(orderPieces(tax), HI, ORDERS_NAMESPACES))).toEqual([]);
      expect(englishLeft(render(h(InvoiceTaxSwitch, { invoiceId: "i1", tax }), HI, INVOICES_NAMESPACES))).toEqual([]);
    }
  });
});
