import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { renderPlanInvoicePdf } from "@platterly/contract/plan-invoice-pdf";
import { currencyOf, currencySymbol, formatAddress, moneyFor, moneyPdf, type CountryCode, type Currency } from "@platterly/contract";
import { prisma } from "@/lib/db";
import { gstLines, type InvoiceSnapshot } from "./math";

// IST, so the invoice date matches the month in its number.
const formatDate = (date: Date) => date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const inr = (n: unknown) => `Rs. ${Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const addressOf = (p: { addressLine1: string | null; addressLine2: string | null; city: string | null; state: string | null; postalCode: string | null; country: string | null }) =>
  [p.addressLine1, p.addressLine2, [p.city, p.postalCode].filter(Boolean).join(" "), p.state, p.country].filter(Boolean) as string[];

const COUNTRY_OF: Readonly<Record<Exclude<Currency, "INR">, CountryCode>> = { USD: "US", GBP: "GB", CAD: "CA", AUD: "AU" };

/**
 * How one invoice or credit note prints its money, buyer and footer. India (no currency in the snapshot): exactly as before. Abroad (W9): the
 * payment's currency, the buyer's address the way its country writes it, and the export wording and LUT as they were on the day it was paid.
 */
function printing(snapshot: InvoiceSnapshot) {
  const currency = currencyOf(snapshot.currency);
  if (currency === "INR") return { amount: inr, buyerLines: addressOf(snapshot.buyer), currencyLabel: undefined, footerNote: snapshot.seller.note, taxWord: "GST" };
  const b = snapshot.buyer;
  const exportLine = snapshot.exportNote ? [snapshot.exportNote, snapshot.lutNumber ? `LUT: ${snapshot.lutNumber}` : ""].filter(Boolean).join(" ") : null;
  return {
    amount: (n: unknown) => moneyPdf(n, currency, moneyFor(currency).locale),
    buyerLines: [...formatAddress(COUNTRY_OF[currency], { line1: b.addressLine1, line2: b.addressLine2, city: b.city, region: b.state, postcode: b.postalCode }), ...(b.country ? [b.country] : [])],
    currencyLabel: `Currency: ${currency} (${currencySymbol(currency)})`,
    footerNote: [exportLine, snapshot.seller.note].filter(Boolean).join("\n") || null,
    taxWord: "tax",
  };
}

/**
 * The PDF of one paid plan invoice, the same layout the business downloads in its product, from the frozen snapshot. Used by the staff download and by the
 * Platform's Invoices page. `scope` limits the lookup to one business and product, so a payment id from another business is simply not found.
 */
export async function renderPaymentInvoice(id: string, scope?: { businessId: string; productKey: string }): Promise<{ bytes: ArrayBuffer; fileName: string } | null> {
  const payment = await prisma.subscriptionPayment.findFirst({ where: { id, status: "PAID", ...(scope ?? {}) }, include: { plan: { select: { name: true } }, product: { select: { name: true } } } });
  if (!payment?.invoiceSnapshot || !payment.invoiceNumber || !payment.paidAt) return null;
  const snapshot = payment.invoiceSnapshot as unknown as InvoiceSnapshot;
  const { seller, buyer, gst, highlights, credit } = snapshot;
  const print = printing(snapshot);

  const logo = await readFile(path.join(process.cwd(), "public", "platterly-logo.png"));
  const bytes = renderPlanInvoicePdf({
    logo: new Uint8Array(logo),
    invoiceNumber: payment.invoiceNumber,
    date: formatDate(payment.paidAt),
    productName: payment.product.name,
    statusLabel: "PAID",
    seller: { name: seller.legalName ?? "Platterly", lines: addressOf(seller), gstin: seller.gstin, pan: seller.pan, sac: seller.sacCode, email: seller.email, phone: seller.phone },
    billedTo: { name: buyer.name, lines: print.buyerLines, gstin: buyer.gstin },
    planName: payment.plan.name,
    planStatus: "Active",
    subscriptionRef: id.slice(-8).toUpperCase(),
    term: payment.interval === "ANNUAL" ? "1 year (365 days)" : "30 days",
    period: `${payment.periodStart ? formatDate(payment.periodStart) : ""} - ${payment.periodEnd ? formatDate(payment.periodEnd) : ""}`,
    paymentMethod: "Razorpay",
    transactionId: payment.razorpayPaymentId ?? "-",
    features: highlights,
    amount: print.amount(credit ? credit.planPrice : payment.amount),
    ...(credit ? { creditLine: { label: credit.label, amount: `-${print.amount(credit.amount)}` } } : {}),
    taxLines: gst.lines.map((line) => ({ label: line.label, amount: print.amount(line.amount) })),
    ...(print.currencyLabel ? { currencyLabel: print.currencyLabel } : {}),
    total: print.amount(payment.total),
    totalLabel: "Total Paid",
    paymentNote: "Payment received through Razorpay. Your plan is active and all its features are available.",
    footerNote: print.footerNote,
  });
  return { bytes, fileName: `${payment.invoiceNumber}.pdf` };
}

/**
 * The credit note for one refund: the invoice's own layout (same seller, buyer and GST split from the frozen snapshot) with the refunded amount and its GST share,
 * numbered in the credit note series and pointing back to the invoice it reduces. Staff only for now.
 */
export async function renderCreditNote(refundId: string, scope?: { businessId: string; productKey: string }): Promise<{ bytes: ArrayBuffer; fileName: string } | null> {
  const refund = await prisma.refund.findFirst({ where: { id: refundId, ...(scope ? { payment: scope } : {}) }, include: { payment: { include: { plan: { select: { name: true } }, product: { select: { name: true } } } } } });
  const payment = refund?.payment;
  if (!refund || !payment?.invoiceSnapshot || !payment.invoiceNumber) return null;
  const snapshot = payment.invoiceSnapshot as unknown as InvoiceSnapshot;
  const { seller, buyer, gst, highlights } = snapshot;
  const print = printing(snapshot);
  const logo = await readFile(path.join(process.cwd(), "public", "platterly-logo.png"));
  const bytes = renderPlanInvoicePdf({
    logo: new Uint8Array(logo),
    invoiceNumber: refund.creditNoteNumber,
    date: formatDate(refund.issuedAt),
    productName: payment.product.name,
    statusLabel: "REFUNDED",
    document: { title: "CREDIT NOTE", numberLabel: "Credit Note #:", typeLabel: "Refund" },
    seller: { name: seller.legalName ?? "Platterly", lines: addressOf(seller), gstin: seller.gstin, pan: seller.pan, sac: seller.sacCode, email: seller.email, phone: seller.phone },
    billedTo: { name: buyer.name, lines: print.buyerLines, gstin: buyer.gstin },
    planName: payment.plan.name,
    planStatus: refund.endMode === "END_NOW" ? "Ended" : "Ends at the paid period's end",
    subscriptionRef: payment.id.slice(-8).toUpperCase(),
    term: payment.interval === "ANNUAL" ? "1 year (365 days)" : "30 days",
    period: `${payment.periodStart ? formatDate(payment.periodStart) : ""} - ${payment.periodEnd ? formatDate(payment.periodEnd) : ""}`,
    paymentMethod: "Razorpay",
    transactionId: refund.razorpayRefundId,
    features: highlights,
    amount: print.amount(refund.amount),
    taxLines: gstLines(gst.kind, Number(payment.gstPercent), Number(refund.gstAmount)).map((line) => ({ label: line.label, amount: print.amount(line.amount) })),
    ...(print.currencyLabel ? { currencyLabel: print.currencyLabel } : {}),
    total: print.amount(refund.total),
    totalLabel: "Total Refunded",
    paymentNote: `Refund against invoice ${payment.invoiceNumber}, sent back through Razorpay to the way it was paid. Banks usually take 5 to 7 working days to show it.`,
    footerNote: print.footerNote,
    labels: { amountLabel: `Refund Amount (before ${print.taxWord})` },
  });
  return { bytes, fileName: `${refund.creditNoteNumber}.pdf` };
}
