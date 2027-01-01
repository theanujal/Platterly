import { describe, expect, it, vi } from "vitest";
import { pdfTextLines } from "../../../../../../packages/contract/__tests__/pdf-text";
import type { InvoiceSnapshot } from "../math";

// Worldwide step 0: Platterly's own plan invoice and credit note (the PDFs businesses download), and the Ops rupee formatters, locked exactly as they are
// today: Rs. amounts, Indian grouping, the CGST/SGST or IGST split, IST dates, A4 positions. No database: the rows are passed in.
const findPayment = vi.fn();
const findRefund = vi.fn();
vi.mock("@/lib/db", () => ({ prisma: { subscriptionPayment: { findFirst: findPayment }, refund: { findFirst: findRefund } } }));
const { renderPaymentInvoice, renderCreditNote } = await import("../invoice-pdf");
const { money } = await import("@/components/ui");
const { inr } = await import("@/modules/dashboard/dashboard");

const snapshot = (kind: "INTRA" | "INTER", over: Partial<InvoiceSnapshot> = {}): InvoiceSnapshot => ({
  seller: { legalName: "Platterly Technologies Pvt Ltd", addressLine1: "12, MG Road", addressLine2: null, city: "Bengaluru", state: "Karnataka", stateCode: "29", postalCode: "560001", country: "India", gstin: "29ABCDE1234F1Z5", pan: "ABCDE1234F", sacCode: "998314", email: "billing@platterly.in", phone: "+91 98000 00000", website: null, note: "This is a computer-generated invoice." },
  buyer: { name: "Annapoorna Caterers", addressLine1: "1 FC Road", addressLine2: null, city: kind === "INTRA" ? "Mysuru" : "Pune", state: kind === "INTRA" ? "Karnataka" : "Maharashtra", postalCode: kind === "INTRA" ? "570001" : "411004", country: "India", gstin: kind === "INTRA" ? "29AAPFU0939F1ZV" : "27AAPFU0939F1ZV" },
  gst: kind === "INTRA" ? { kind, lines: [{ label: "CGST (9%)", amount: 2699.91 }, { label: "SGST (9%)", amount: 2699.91 }] } : { kind, lines: [{ label: "IGST (18%)", amount: 5399.82 }] },
  highlights: ["Unlimited orders", "Kitchen dashboard", "WhatsApp alerts"],
  ...over,
});

const payment = (kind: "INTRA" | "INTER", over: Record<string, unknown> = {}) => ({
  id: "pay_cuid_0000abcd1234",
  invoiceSnapshot: snapshot(kind),
  invoiceNumber: "FPAC-26-12-3",
  paidAt: new Date("2026-12-01T20:00:00Z"),
  plan: { name: "Premium Plan" },
  product: { name: "Caterly" },
  interval: "ANNUAL",
  periodStart: new Date("2026-12-01T20:00:00Z"),
  periodEnd: new Date("2027-12-01T20:00:00Z"),
  razorpayPaymentId: "pay_RzP123456",
  amount: 29999.5,
  total: 35399.32,
  gstPercent: 18,
  ...over,
});

describe("India lock: Platterly plan invoice and credit note", () => {
  it("an intra-state annual invoice with an upgrade credit (CGST + SGST)", async () => {
    findPayment.mockResolvedValueOnce(payment("INTRA", { invoiceSnapshot: snapshot("INTRA", { credit: { planPrice: 35000, amount: 5000.5, label: "Credit from your Basic plan" } }) }));
    const file = await renderPaymentInvoice("pay_cuid_0000abcd1234");
    expect(file?.fileName).toBe("FPAC-26-12-3.pdf");
    expect(pdfTextLines(file!.bytes)).toMatchSnapshot();
  });

  it("an inter-state monthly invoice (IGST)", async () => {
    findPayment.mockResolvedValueOnce(payment("INTER", { interval: "MONTHLY", amount: 2999, total: 3538.82, periodEnd: new Date("2026-12-31T20:00:00Z"), invoiceSnapshot: snapshot("INTER", { gst: { kind: "INTER", lines: [{ label: "IGST (18%)", amount: 539.82 }] } }) }));
    expect(pdfTextLines((await renderPaymentInvoice("pay_cuid_0000abcd1234"))!.bytes)).toMatchSnapshot();
  });

  it("a credit note for a part refund (CGST + SGST)", async () => {
    findRefund.mockResolvedValueOnce({ id: "ref_1", creditNoteNumber: "FPCN-26-12-1", issuedAt: new Date("2026-12-10T06:00:00Z"), endMode: "END_NOW", razorpayRefundId: "rfnd_RzP987", amount: 10000, gstAmount: 1800, total: 11800, payment: payment("INTRA") });
    const file = await renderCreditNote("ref_1");
    expect(file?.fileName).toBe("FPCN-26-12-1.pdf");
    expect(pdfTextLines(file!.bytes)).toMatchSnapshot();
  });

  it("the Ops rupee formatters print exactly today's output", () => {
    const amounts = [0, 7.5, 60000, 121558.14, 1234567.891];
    expect({ money: amounts.map((a) => money(a)), dashboardInr: amounts.map(inr) }).toMatchSnapshot();
  });
});
