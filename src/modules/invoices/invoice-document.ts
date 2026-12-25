import { getGuestCount } from "@/modules/orders/order-card";
import { invoiceDisplayStatus } from "./invoice-status";
import { round2 } from "@/modules/payments/payment-math";
import { currencyOf, type Currency } from "@platterly/contract/money";
import { parseTaxLines, taxLabel, type ChargedTaxLine } from "@platterly/contract/tax";

/**
 * Everything the invoice or receipt shows, worked out once and shared by the invoice page, the customer's link and the PDF,
 * so the three can never disagree (AJ, 2026-10-10: laid out like the sample bill). Pure: no database, no formatting.
 */

type InvoiceStatusValue = "DRAFT" | "SENT" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";

export interface DocumentSource {
  type: "INVOICE" | "RECEIPT";
  number: string;
  status: InvoiceStatusValue;
  issueDate: Date;
  dueDate: Date | null;
  customerName: string;
  customerPhone: string | null;
  customerAddress: string | null;
  businessName: string;
  businessAddress: string | null;
  businessGstNumber: string | null;
  /** Outside India (W6): the kitchen's tax number and its country's name for it. */
  businessTaxNumber?: string | null;
  businessTaxLabel?: string | null;
  /** Tax on top (W6); false or missing on an invoice from before it. */
  taxExtra?: boolean;
  taxLines?: unknown;
  gstEnabled: boolean;
  gstType: "CGST_SGST" | "IGST";
  gstRate: unknown;
  taxableValue: unknown;
  cgst: unknown;
  sgst: unknown;
  igst: unknown;
  total: unknown;
  /** Saved with the invoice (W4); missing or unknown reads INR. */
  currency?: string | null;
  terms: string | null;
  notes: string | null;
  items: { id?: string; description: string; detail: string | null; hsnSac: string | null; quantity: unknown; rate: unknown; amount: unknown }[];
  order: {
    orderNumber: string | null;
    total: unknown;
    discount: unknown;
    eventStartDate: Date;
    eventEndDate: Date;
    venue: string | null;
    totalParticipants: number | null;
    adultCount: number | null;
    childBelow5Count: number | null;
    child5To10Count: number | null;
    eventType: { name: string } | null;
    mealPlanEntries: { menu: { name: string } | null; items: { name: string; itemType: string; isExtra: boolean; menuItem: { categories: { category: { name: string } }[] } | null }[] }[];
  };
}

export type StatusTone = "info" | "success" | "warning" | "danger" | "neutral";

export interface InvoiceDocument {
  type: "INVOICE" | "RECEIPT";
  title: "INVOICE" | "TAX INVOICE" | "RECEIPT";
  number: string;
  issueDate: Date;
  dueDate: Date | null;
  /** `taxIds` (W6): the registration numbers outside India, the kitchen's first, then a second tax's own (QST). Left out when there are none. */
  business: { name: string; address: string | null; gstNumber: string | null; taxIds?: { label: string; number: string }[] };
  orderNumber: string | null;
  status: { label: string; tone: StatusTone };
  customer: { name: string; phone: string | null; address: string | null };
  event: { type: string | null; start: Date; end: Date; guests: number | null; venue: string | null };
  menu: { name: string | null; groups: { name: string; items: string[] }[] } | null;
  charges: { id: string; description: string; detail: string | null; hsnSac: string | null; quantity: number; rate: number; amount: number }[];
  gst: { enabled: boolean; type: "CGST_SGST" | "IGST"; rate: number; taxableValue: number; cgst: number; sgst: number; igst: number };
  /** The tax on top of `net` (W6). Left out on an invoice with no tax, and on one from before W6, which has only `gst`. */
  tax?: { net: number; lines: ChargedTaxLine[]; /** A UK VAT invoice shows, for each line, its rate and the amount without VAT. */ vatRate: number | null };
  summary: { label: string; value: number; kind?: "discount" | "balance" }[];
  total: number;
  /** The invoice's own currency (W4): every amount above is in it. */
  currency: Currency;
  notes: string | null;
  terms: string | null;
}

const num = (v: unknown) => Number(v);

/** The paper's status words (English, also in the PDF), by code: the invoice page finds a label's code here to translate it. */
export const PAPER_STATUS_LABEL = { UNPAID: "UNPAID", PARTIALLY_PAID: "PARTIALLY PAID", PAID: "PAID", OVERDUE: "OVERDUE", CANCELLED: "CANCELLED" } as const;
export type PaperStatusCode = keyof typeof PAPER_STATUS_LABEL;
export const paperStatusCode = (label: string) => (Object.keys(PAPER_STATUS_LABEL) as PaperStatusCode[]).find((code) => PAPER_STATUS_LABEL[code] === label);

/** The payment summary's row names (English, also in the PDF), by key. The document keeps only the label, so its shape (and the India lock) is unchanged. */
export const SUMMARY_LABEL = {
  orderTotal: "Order Total",
  receivedThis: "Received (this receipt)",
  paidSoFar: "Total Paid So Far",
  balanceDue: "Balance Due",
  original: "Original Amount",
  discount: "Discount",
  afterDiscount: "Total After Discount",
  subtotal: "Subtotal",
  total: "Total",
  amountPaid: "Amount Paid",
} as const;
export type SummaryKey = keyof typeof SUMMARY_LABEL;
export const summaryKey = (label: string) => (Object.keys(SUMMARY_LABEL) as SummaryKey[]).find((key) => SUMMARY_LABEL[key] === label);

const STATUS: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: PAPER_STATUS_LABEL.UNPAID, tone: "info" },
  SENT: { label: PAPER_STATUS_LABEL.UNPAID, tone: "info" },
  PARTIALLY_PAID: { label: PAPER_STATUS_LABEL.PARTIALLY_PAID, tone: "warning" },
  PAID: { label: PAPER_STATUS_LABEL.PAID, tone: "success" },
  OVERDUE: { label: PAPER_STATUS_LABEL.OVERDUE, tone: "danger" },
  CANCELLED: { label: PAPER_STATUS_LABEL.CANCELLED, tone: "neutral" },
};

/** Dishes grouped under the category they belong to, then the add-ons: what the customer is getting. Each dish is listed once. */
export function menuForDocument(entries: DocumentSource["order"]["mealPlanEntries"]): InvoiceDocument["menu"] {
  const names = [...new Set(entries.map((e) => e.menu?.name).filter((n): n is string => Boolean(n)))];
  const groups = new Map<string, Set<string>>();
  const add = (group: string, label: string) => (groups.get(group) ?? groups.set(group, new Set()).get(group)!).add(label);
  for (const entry of entries) {
    for (const item of entry.items) {
      if (item.itemType === "ADD_ON") add("Add-ons & Live Counters", item.name);
      else add(item.menuItem?.categories[0]?.category.name ?? "Other", item.isExtra ? `${item.name} (Extra)` : item.name);
    }
  }
  if (names.length === 0 && groups.size === 0) return null;
  return { name: names.length > 0 ? names.join(" + ") : null, groups: [...groups.entries()].map(([name, items]) => ({ name, items: [...items] })) };
}

export function buildInvoiceDocument(source: DocumentSource, paid: number, now: Date = new Date()): InvoiceDocument {
  const isReceipt = source.type === "RECEIPT";
  const total = num(source.total);
  const status = isReceipt ? STATUS.PAID : (STATUS[invoiceDisplayStatus(source.status, source.dueDate, now)] ?? STATUS.DRAFT);
  const orderTotal = num(source.order.total);
  const discount = num(source.order.discount);

  // Tax on top: the invoice's own copy of the order's lines. The rows read price, tax, total.
  const taxLines = !isReceipt && source.taxExtra ? parseTaxLines(source.taxLines) : [];
  const net = num(source.taxableValue);
  const taxIds = [
    ...(source.businessTaxNumber && source.businessTaxLabel ? [{ label: source.businessTaxLabel, number: source.businessTaxNumber }] : []),
    ...taxLines.flatMap((line) => (line.number ? [{ label: `${line.name} number`, number: line.number }] : [])),
  ];
  const priceRows: InvoiceDocument["summary"] = [
    ...(discount > 0 || taxLines.length === 0 ? [{ label: SUMMARY_LABEL.original, value: round2((taxLines.length > 0 ? net : total) + discount) }] : []),
    ...(discount > 0 ? [{ label: SUMMARY_LABEL.discount, value: discount, kind: "discount" as const }] : []),
    ...(taxLines.length > 0
      ? [{ label: SUMMARY_LABEL.subtotal, value: net }, ...taxLines.map((line) => ({ label: taxLabel(line), value: line.amount })), { label: SUMMARY_LABEL.total, value: total }]
      : [{ label: SUMMARY_LABEL.afterDiscount, value: total }]),
  ];

  // An invoice sums up its own total against what has been paid; a receipt shows the payment it acknowledges against the order.
  const summary: InvoiceDocument["summary"] = isReceipt
    ? [
        { label: SUMMARY_LABEL.orderTotal, value: orderTotal },
        { label: SUMMARY_LABEL.receivedThis, value: total },
        { label: SUMMARY_LABEL.paidSoFar, value: paid },
        { label: SUMMARY_LABEL.balanceDue, value: Math.max(round2(orderTotal - paid), 0), kind: "balance" },
      ]
    : [
        ...priceRows,
        { label: SUMMARY_LABEL.amountPaid, value: paid },
        { label: SUMMARY_LABEL.balanceDue, value: Math.max(round2(total - paid), 0), kind: "balance" },
      ];

  return {
    type: source.type,
    // Australia asks for the words "tax invoice" when GST is charged; its tax number is the only one called ABN.
    title: isReceipt ? "RECEIPT" : source.businessTaxLabel === "ABN" && taxLines.length > 0 ? "TAX INVOICE" : "INVOICE",
    number: source.number,
    issueDate: source.issueDate,
    dueDate: isReceipt ? null : source.dueDate,
    business: { name: source.businessName, address: source.businessAddress, gstNumber: source.businessGstNumber, ...(taxIds.length > 0 ? { taxIds } : {}) },
    orderNumber: source.order.orderNumber,
    status,
    customer: { name: source.customerName, phone: source.customerPhone, address: source.customerAddress },
    event: { type: source.order.eventType?.name ?? null, start: source.order.eventStartDate, end: source.order.eventEndDate, guests: getGuestCount(source.order), venue: source.order.venue },
    menu: menuForDocument(source.order.mealPlanEntries),
    charges: source.items.map((i, index) => ({ id: i.id ?? String(index), description: i.description, detail: i.detail, hsnSac: i.hsnSac, quantity: num(i.quantity), rate: num(i.rate), amount: num(i.amount) })),
    gst: { enabled: source.gstEnabled, type: source.gstType, rate: num(source.gstRate), taxableValue: num(source.taxableValue), cgst: num(source.cgst), sgst: num(source.sgst), igst: num(source.igst) },
    ...(taxLines.length > 0 ? { tax: { net, lines: taxLines, vatRate: taxLines.find((line) => line.name === "VAT")?.rate ?? null } } : {}),
    summary,
    total,
    currency: currencyOf(source.currency),
    notes: source.notes,
    terms: source.terms,
  };
}
