import { afterEach, describe, expect, it, vi } from "vitest";
import { notFound } from "next/navigation";

// Languages L2 (invoices, Task 6): the invoice and payment actions' messages, in the person's language. Sign-in, location checks and the
// invoice/payment modules are stubbed (their real throws carry these keys: src/modules/payments/__tests__/payments.test.ts); the shared
// team-payments change in between is real. Only the text is under test.
const lang = vi.hoisted(() => ({ locale: "en" as "en" | "hi" }));
const stubs = vi.hoisted(() => ({
  assertOrder: vi.fn(async () => undefined),
  permission: vi.fn<(wanted: unknown, organizationId: string) => Promise<void>>(async () => undefined),
  generate: vi.fn(),
  cancel: vi.fn(),
  setTax: vi.fn(),
  sendInvoice: vi.fn(),
  sendReceipt: vi.fn(),
  approved: vi.fn(async () => undefined),
  record: vi.fn(),
  confirm: vi.fn(),
  reject: vi.fn(),
  createLink: vi.fn(),
  sendLink: vi.fn(),
}));

vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: "u1", name: "Owner" } }, organizationId: "org1" }),
  requirePermission: stubs.permission,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/modules/locations/active-location", () => ({ assertOrderAtMyLocation: stubs.assertOrder, assertInvoiceAtMyLocation: async () => undefined, assertPaymentAtMyLocation: async () => undefined }));
vi.mock("@/modules/invoices/invoice", async () => {
  const { KeyedError } = await import("@/lib/errors");
  return { InvoiceError: class InvoiceError extends KeyedError {}, generateInvoiceFromOrder: stubs.generate, cancelInvoice: stubs.cancel, setInvoiceTax: stubs.setTax };
});
vi.mock("@/modules/invoices/invoice-send", () => ({ sendInvoiceDocument: stubs.sendInvoice, sendReceiptForPayment: stubs.sendReceipt }));
vi.mock("@/modules/payments/payment", async () => {
  const { KeyedError } = await import("@/lib/errors");
  return { PaymentError: class PaymentError extends KeyedError {}, assertCustomerApproved: stubs.approved, recordPayment: stubs.record, confirmPayment: stubs.confirm, rejectPayment: stubs.reject };
});
vi.mock("@/modules/payments/payment-links", () => ({ createPaymentLink: stubs.createLink, sendPaymentLink: stubs.sendLink }));
// Hindi stand-ins for the new keys (the real drafts come in Task 7) over hi.json; English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  type M = Record<string, Record<string, unknown>>;
  const en = (await import("../../../../../packages/messages/en.json")).default as unknown as M;
  const hiJson = (await import("../../../../../packages/messages/hi.json")).default as unknown as M;
  const hi = {
    ...en,
    ...hiJson,
    payments: {
      ...en.payments,
      blocked: "ग्राहक के मेन्यू मंज़ूर करने के बाद ही भुगतान दर्ज होगा।",
      errors: {
        amountZero: "शून्य से ज़्यादा रकम डालें।",
        overBalance: "यह बकाया {amount} से ज़्यादा है।",
        typeMethod: "भुगतान का प्रकार और तरीका चुनें।",
        notAwaitingConfirm: "सिर्फ़ इंतज़ार वाला भुगतान पक्का हो सकता है।",
        notUpiReject: "सिर्फ़ ग्राहक का बताया UPI भुगतान ठुकराया जा सकता है।",
        noReceipt: "इस भुगतान की रसीद अभी नहीं बनी।",
        linkKind: "लिंक किसलिए है, चुनें।",
      },
      notice: {
        ...(en.payments.notice as M),
        recorded: "भुगतान दर्ज हुआ।",
        confirmed: "भुगतान पक्का हुआ।",
        emailSent: "ईमेल से भेजा गया।",
        emailNone: "ग्राहक का ईमेल नहीं है, कुछ नहीं भेजा।",
        emailQueued: "कतार में है, ईमेल अभी जुड़ा नहीं।",
        linkReadyFallback: "भुगतान लिंक तैयार।",
        linkSent: "भुगतान लिंक भेजा गया।",
        linkQueued: "भुगतान लिंक कतार में, लिंक कॉपी करके भेजें।",
      },
    },
    invoices: {
      ...en.invoices,
      errors: { alreadyInvoiced: "इस ऑर्डर का इनवॉइस {number} पहले से है।", gstRate: "GST दर 0 से 28 के बीच हो।", hasPayments: "भुगतान वाला इनवॉइस रद्द नहीं हो सकता।" },
    },
  };
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: lang.locale, messages: (lang.locale === "hi" ? hi : en) as never, namespace: namespace as never }) };
});

import hiJson from "../../../../../packages/messages/hi.json";
import { InvoiceError } from "@/modules/invoices/invoice";
import { PaymentError } from "@/modules/payments/payment";
import { cancelInvoiceAction, confirmPaymentAction, createInvoiceAction, createPaymentLinkAction, recordPaymentAction, rejectPaymentAction, sendInvoiceAction, sendReceiptAction, setInvoiceTaxAction } from "../actions";

const both = async <T>(run: () => Promise<T>) => {
  lang.locale = "en";
  const en = await run();
  lang.locale = "hi";
  const hi = await run();
  return { en, hi };
};
const PAY = { orderId: "o1", invoiceId: null, amount: 100, type: "PARTIAL", method: "CASH", receivedAt: "2026-12-20", reference: "", sendReceipt: false };
const refusal = (Kind: typeof PaymentError | typeof InvoiceError, message: string, key: string, params?: Record<string, string>) => new Kind(message, { key, params });

afterEach(() => {
  lang.locale = "en";
  vi.clearAllMocks();
});

describe("payment refusals in the person's language; English exactly as today", () => {
  it("record: an amount of 0, over the balance, an unapproved order, a bad type or method", async () => {
    stubs.record.mockRejectedValue(refusal(PaymentError, "Enter an amount greater than zero.", "payments.errors.amountZero"));
    const zero = await both(() => recordPaymentAction({ ...PAY, amount: 0 }));
    expect(zero.en).toEqual({ ok: false, error: "Enter an amount greater than zero." });
    expect(zero.hi).toEqual({ ok: false, error: "शून्य से ज़्यादा रकम डालें।" });

    stubs.record.mockRejectedValue(refusal(PaymentError, "That is more than the balance of ₹4,000.", "payments.errors.overBalance", { amount: "₹4,000" }));
    const over = await both(() => recordPaymentAction({ ...PAY, amount: 4001 }));
    expect(over.en).toEqual({ ok: false, error: "That is more than the balance of ₹4,000." });
    expect(over.hi).toEqual({ ok: false, error: "यह बकाया ₹4,000 से ज़्यादा है।" });

    stubs.approved.mockRejectedValueOnce(refusal(PaymentError, "Payments can be recorded once the customer approves the menu.", "payments.blocked")).mockRejectedValueOnce(refusal(PaymentError, "Payments can be recorded once the customer approves the menu.", "payments.blocked"));
    const blocked = await both(() => recordPaymentAction(PAY));
    expect(blocked.en).toEqual({ ok: false, error: "Payments can be recorded once the customer approves the menu." });
    expect(blocked.hi).toEqual({ ok: false, error: "ग्राहक के मेन्यू मंज़ूर करने के बाद ही भुगतान दर्ज होगा।" });

    const bad = await both(() => recordPaymentAction({ ...PAY, type: "GIFT" }));
    expect(bad.en).toEqual({ ok: false, error: "Choose a payment type and method." });
    expect(bad.hi).toEqual({ ok: false, error: "भुगतान का प्रकार और तरीका चुनें।" });
  });

  it("confirming a confirmed payment; rejecting a non-UPI one", async () => {
    stubs.confirm.mockRejectedValue(refusal(PaymentError, "Only a payment that is awaiting confirmation can be confirmed.", "payments.errors.notAwaitingConfirm"));
    const confirm = await both(() => confirmPaymentAction("p1", false));
    expect(confirm.en).toEqual({ ok: false, error: "Only a payment that is awaiting confirmation can be confirmed." });
    expect(confirm.hi).toEqual({ ok: false, error: "सिर्फ़ इंतज़ार वाला भुगतान पक्का हो सकता है।" });

    stubs.reject.mockRejectedValue(refusal(PaymentError, "Only a UPI payment the customer reported can be rejected here.", "payments.errors.notUpiReject"));
    const reject = await both(() => rejectPaymentAction("p1"));
    expect(reject.en).toEqual({ ok: false, error: "Only a UPI payment the customer reported can be rejected here." });
    expect(reject.hi).toEqual({ ok: false, error: "सिर्फ़ ग्राहक का बताया UPI भुगतान ठुकराया जा सकता है।" });
  });

  it("a receipt that is missing; a link of an unknown kind", async () => {
    stubs.sendReceipt.mockResolvedValue(null);
    const receipt = await both(() => sendReceiptAction("p1"));
    expect(receipt.en).toEqual({ ok: false, error: "This payment has no receipt yet." });
    expect(receipt.hi).toEqual({ ok: false, error: "इस भुगतान की रसीद अभी नहीं बनी।" });

    const kind = await both(() => createPaymentLinkAction({ orderId: "o1", kind: "GIFT" as never, send: false }));
    expect(kind.en).toEqual({ ok: false, error: "Choose what the link is for." });
    expect(kind.hi).toEqual({ ok: false, error: "लिंक किसलिए है, चुनें।" });
  });
});

describe("invoice refusals in the person's language", () => {
  it("a second invoice, a GST rate of 30, cancelling a paid invoice", async () => {
    stubs.generate.mockRejectedValue(refusal(InvoiceError, "This order already has invoice INV-0001.", "invoices.errors.alreadyInvoiced", { number: "INV-0001" }));
    const second = await both(() => createInvoiceAction("o1", { gstType: "CGST_SGST", gstRate: 5, dueDate: "" }));
    expect(second.en).toEqual({ ok: false, error: "This order already has invoice INV-0001." });
    expect(second.hi).toEqual({ ok: false, error: "इस ऑर्डर का इनवॉइस INV-0001 पहले से है।" });

    stubs.generate.mockRejectedValue(refusal(InvoiceError, "GST rate must be between 0 and 28.", "invoices.errors.gstRate"));
    const gst = await both(() => createInvoiceAction("o1", { gstType: "CGST_SGST", gstRate: 30, dueDate: "" }));
    expect(gst.en).toEqual({ ok: false, error: "GST rate must be between 0 and 28." });
    expect(gst.hi).toEqual({ ok: false, error: "GST दर 0 से 28 के बीच हो।" });

    stubs.cancel.mockRejectedValue(refusal(InvoiceError, "An invoice with payments on it cannot be cancelled.", "invoices.errors.hasPayments"));
    const cancel = await both(() => cancelInvoiceAction("i1"));
    expect(cancel.en).toEqual({ ok: false, error: "An invoice with payments on it cannot be cancelled." });
    expect(cancel.hi).toEqual({ ok: false, error: "भुगतान वाला इनवॉइस रद्द नहीं हो सकता।" });
  });
});

describe("Charge tax (W6 Task 5)", () => {
  it("a refusal is worded for the person", async () => {
    for (const [message, key] of [["Cancel this invoice and make a new one to change its tax.", "taxSent"], ["The customer has already paid more than the total without tax.", "paidOverNet"], ["The customer has already paid more than the new total.", "paidOverTotal"]]) {
      stubs.setTax.mockRejectedValue(refusal(InvoiceError, "not the catalog's words", `invoices.errors.${key}`));
      expect((await both(() => setInvoiceTaxAction("i1", false))).en).toEqual({ ok: false, error: message });
    }
  });
  it("Create Invoice needs the create right and the draft's switch the edit right; the switch is passed on only when it is sent", async () => {
    stubs.permission.mockClear();
    stubs.generate.mockResolvedValue({ id: "i1" });
    stubs.setTax.mockResolvedValue({ orderId: "o1" });
    await createInvoiceAction("o1", { dueDate: "" });
    expect(stubs.generate).toHaveBeenLastCalledWith("org1", "o1", { gstType: undefined, gstRate: undefined, chargeTax: undefined, dueDate: null, actorUserId: "u1" });
    await createInvoiceAction("o1", { chargeTax: false, dueDate: "" });
    expect(stubs.generate.mock.lastCall?.[2]).toMatchObject({ chargeTax: false });
    expect(await setInvoiceTaxAction("i1", true)).toEqual({ ok: true });
    expect(stubs.setTax).toHaveBeenLastCalledWith("org1", "i1", true, "u1");
    expect(stubs.permission.mock.calls.map((call) => call[0])).toEqual([{ invoices: ["create"] }, { invoices: ["create"] }, { invoices: ["edit"] }]);
  });
});

describe("success notices in the person's language", () => {
  it("recorded, recorded + sent, recorded + no email, confirmed", async () => {
    stubs.record.mockResolvedValue({ id: "p1" });
    const recorded = await both(() => recordPaymentAction(PAY));
    expect(recorded.en).toEqual({ ok: true, message: "Payment recorded." });
    expect(recorded.hi).toEqual({ ok: true, message: "भुगतान दर्ज हुआ।" });

    stubs.sendReceipt.mockResolvedValue({ emailActive: true, hasEmail: true });
    const sent = await both(() => recordPaymentAction({ ...PAY, sendReceipt: true }));
    expect(sent.en).toEqual({ ok: true, message: "Payment recorded. Sent by email." });
    expect(sent.hi).toEqual({ ok: true, message: "भुगतान दर्ज हुआ। ईमेल से भेजा गया।" });

    stubs.sendReceipt.mockResolvedValue({ emailActive: true, hasEmail: false });
    const none = await both(() => recordPaymentAction({ ...PAY, sendReceipt: true }));
    expect(none.en).toEqual({ ok: true, message: "Payment recorded. The customer has no email address on file, so nothing was emailed." });
    expect(none.hi).toEqual({ ok: true, message: "भुगतान दर्ज हुआ। ग्राहक का ईमेल नहीं है, कुछ नहीं भेजा।" });

    stubs.confirm.mockResolvedValue({ orderId: "o1", invoiceId: null });
    const confirmed = await both(() => confirmPaymentAction("p1", false));
    expect(confirmed.en).toEqual({ ok: true, message: "Payment confirmed." });
    expect(confirmed.hi).toEqual({ ok: true, message: "भुगतान पक्का हुआ।" });
  });

  it("an invoice sent while email is not connected", async () => {
    stubs.sendInvoice.mockResolvedValue({ emailActive: false, hasEmail: true });
    const queued = await both(() => sendInvoiceAction("i1"));
    expect(queued.en).toEqual({ ok: true, message: "Queued, but email is not connected yet, so nothing is delivered until it is." });
    expect(queued.hi).toEqual({ ok: true, message: "कतार में है, ईमेल अभी जुड़ा नहीं।" });
  });

  it("link ready, link sent, link queued", async () => {
    stubs.createLink.mockResolvedValue({ link: { amount: 500 }, url: "http://x/pay/t" });
    const input = { orderId: "o1", kind: "CUSTOM" as const, amount: 500 };
    const ready = await both(() => createPaymentLinkAction({ ...input, send: false }));
    expect(ready.en).toEqual({ ok: true, message: "Payment link ready.", url: "http://x/pay/t", amount: 500 });
    expect(ready.hi).toMatchObject({ ok: true, message: "भुगतान लिंक तैयार।" });

    stubs.sendLink.mockResolvedValue({ emailActive: true });
    const sent = await both(() => createPaymentLinkAction({ ...input, send: true }));
    expect(sent.en).toMatchObject({ ok: true, message: "Payment link sent." });
    expect(sent.hi).toMatchObject({ ok: true, message: "भुगतान लिंक भेजा गया।" });

    stubs.sendLink.mockResolvedValue({ emailActive: false });
    const queued = await both(() => createPaymentLinkAction({ ...input, send: true }));
    expect(queued.en).toMatchObject({ ok: true, message: "Payment link queued. Email is not connected yet, so copy the link to share it now." });
    expect(queued.hi).toMatchObject({ ok: true, message: "भुगतान लिंक कतार में, लिंक कॉपी करके भेजें।" });
  });
});

describe("internal errors and Next's own interrupts", () => {
  it("a Prisma-like error says only 'something went wrong', in the person's language", async () => {
    const leak = Object.assign(new Error("Invalid `prisma.payment.create()` invocation in /src/modules/payments/payment.ts:123"), { name: "PrismaClientKnownRequestError" });
    stubs.record.mockRejectedValue(leak);
    stubs.generate.mockRejectedValue(leak);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const record = await both(() => recordPaymentAction(PAY));
    const invoice = await both(() => createInvoiceAction("o1", { gstType: "IGST", gstRate: 5, dueDate: "" }));
    spy.mockRestore();
    for (const r of [record, invoice]) {
      expect(r.en).toEqual({ ok: false, error: "Something went wrong." });
      expect(r.hi).toEqual({ ok: false, error: hiJson.orders.errors.somethingWrong });
      expect(JSON.stringify(r.hi)).not.toMatch(/prisma|src/i);
    }
  });

  it("another location's order is still a 404, never a message", async () => {
    stubs.assertOrder.mockImplementation(async () => notFound());
    await expect(recordPaymentAction(PAY)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    await expect(createInvoiceAction("o1", { gstType: "IGST", gstRate: 5, dueDate: "" })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    stubs.assertOrder.mockImplementation(async () => undefined);
  });
});
