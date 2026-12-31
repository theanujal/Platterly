import { describe, it, expect, afterEach } from "vitest";
import { createHmac } from "node:crypto";
import { prisma } from "@/lib/db";
import { createOrder } from "@/modules/orders/order";
import { createCustomer } from "@/modules/customers/customer";
import { resolveToken } from "@/lib/secure-access/token";
import { cancelInvoice, generateInvoiceFromOrder, createInvoiceOnKitchenHandoff, InvoiceError } from "@/modules/invoices/invoice";
import { setChannelMessages } from "@/modules/notifications/channel-settings";
import type { AfterCommit } from "@/lib/after-commit";
import { sendInvoiceDocument } from "@/modules/invoices/invoice-send";
import { assertCustomerApproved, assertInvoiceOfOrder, getCustomerPaymentView, confirmPayment,recordPayment, recordInitialAdvance, parseStagedPayments, recordStagedPayments, rejectPayment, PaymentError } from "../payment";
import { createPaymentLink, resolvePaymentLink } from "../payment-links";
import { getPaymentSettingsView, getRazorpayCredentials, saveAdvancePercent, saveGstSettings, setAutoInvoice, saveRazorpay, saveUpi, setMethodEnabled, buildUpiUri, PaymentSettingsError } from "../payment-settings";
import { decryptSecret, encryptSecret } from "../secret-box";
import { verifyCheckoutSignature, verifyWebhookSignature } from "../razorpay";
import { advanceAmount, derivePaymentState } from "../payment-math";
import { confirmRazorpayPayment, failRazorpayPayment } from "../checkout";

const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.notification.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.payment.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.paymentLink.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.invoice.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.customer.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = 0;
  userIds.length = 0;
});

async function makeOrderWithTotal(total = 10000, gst = false) {
  const org = await prisma.organization.create({
    data: { id: crypto.randomUUID(), name: "Pay Test Kitchen", slug: `pay-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), gstShowOnInvoices: gst, gstNumber: gst ? "29ABCDE1234F1Z5" : null },
  });
  orgIds.push(org.id);
  const actor = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Team", email: `t-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(actor.id);
  const customer = await createCustomer(org.id, { name: "Anoop Jalota", phone: "9876543210", email: "anoop@example.test" }, actor.id);
  const order = await createOrder(
    org.id,
    {
      customerId: customer.id,
      eventStartDate: new Date("2026-12-05"),
      eventEndDate: new Date("2026-12-05"),
      totalParticipants: 100,
      adultCount: 1, individualPricingEnabled: true,
      mealPlanEntries: [{ date: new Date("2026-12-05"), mealType: "DINNER", price: total }],
      // GST inside the total: an order from before W6. Orders with GST on top: src/modules/orders/__tests__/order-tax.test.ts.
      taxExtra: false,
    },
    actor.id,
  );
  return { org, actor, order };
}

describe("payment math", () => {
  it("derives the payment state", () => {
    expect(derivePaymentState(1000, 0)).toBe("UNPAID");
    expect(derivePaymentState(1000, 400)).toBe("PARTIALLY_PAID");
    expect(derivePaymentState(1000, 1000)).toBe("PAID");
  });
  it("advance is a percentage but never more than what is owed", () => {
    expect(advanceAmount(10000, 0, 50)).toBe(5000);
    expect(advanceAmount(10000, 8000, 50)).toBe(2000);
    expect(advanceAmount(10000, 10000, 50)).toBe(0);
  });
});

describe("secrets", () => {
  it("round-trips and does not store the plain text", () => {
    const stored = encryptSecret("super-secret");
    expect(stored).not.toContain("super-secret");
    expect(decryptSecret(stored)).toBe("super-secret");
    expect(() => decryptSecret(stored.slice(0, -3) + "xxx")).toThrow();
  });
  it("Razorpay secrets are stored encrypted, shown masked, and kept when the form leaves them blank", async () => {
    const { org } = await makeOrderWithTotal();
    await saveRazorpay(org.id, { keyId: "rzp_test_ABCDEF1234", keySecret: "key-secret", webhookSecret: "hook-secret" });
    const view = await getPaymentSettingsView(org.id);
    expect(view.razorpay).toEqual({ connected: true, keyIdMasked: "rzp_test_••••••1234", enabled: true });
    expect(JSON.stringify(view)).not.toContain("key-secret");
    const row = await prisma.tenantSetting.findFirstOrThrow({ where: { organizationId: org.id, key: "payments.razorpay" } });
    expect(JSON.stringify(row.value)).not.toContain("key-secret");

    await saveRazorpay(org.id, { keyId: "rzp_test_ABCDEF9999", keySecret: "", webhookSecret: "" });
    expect(await getRazorpayCredentials(org.id)).toMatchObject({ keyId: "rzp_test_ABCDEF9999", keySecret: "key-secret", webhookSecret: "hook-secret" });
    await expect(saveRazorpay(org.id, { keyId: "bad", keySecret: "x", webhookSecret: "y" })).rejects.toBeInstanceOf(PaymentSettingsError);
  });
  it("validates UPI ids and the advance percentage, and builds a fixed-amount UPI link", async () => {
    const { org } = await makeOrderWithTotal();
    await expect(saveUpi(org.id, { upiId: "nope", payeeName: "Kitchen" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await saveUpi(org.id, { upiId: "kitchen@okhdfc", payeeName: "Bhandary's Kitchen" });
    await expect(saveAdvancePercent(org.id, 0)).rejects.toBeInstanceOf(PaymentSettingsError);
    await saveAdvancePercent(org.id, 30);
    const view = await getPaymentSettingsView(org.id);
    expect(view.advancePercent).toBe(30);
    const uri = buildUpiUri(view.upi!, 3000, "ORD-0001");
    expect(uri).toContain("pa=kitchen%40okhdfc");
    expect(uri).toContain("am=3000.00");
  });
});

describe("which methods customers are offered", () => {
  it("a method that is set up is on by default, each can be switched off alone, and both on means both offered", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    await expect(setMethodEnabled(org.id, "upi", true)).rejects.toBeInstanceOf(PaymentSettingsError); // not set up yet
    expect((await getPaymentSettingsView(org.id)).customersCanPay).toBe(false);

    await saveUpi(org.id, { upiId: "kitchen@okhdfc", payeeName: "Kitchen" });
    await saveRazorpay(org.id, { keyId: "rzp_test_ABCDEF1234", keySecret: "s", webhookSecret: "w" });
    let view = await getPaymentSettingsView(org.id);
    expect(view.upi?.enabled).toBe(true);
    expect(view.razorpay.enabled).toBe(true);

    const { url } = await createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "BALANCE" });
    const token = url.split("/pay/")[1];
    expect(await resolvePaymentLink(token)).toMatchObject({ razorpayKeyId: "rzp_test_ABCDEF1234", upi: { upiId: "kitchen@okhdfc" } });

    await setMethodEnabled(org.id, "razorpay", false);
    expect(await resolvePaymentLink(token)).toMatchObject({ razorpayKeyId: null, upi: { upiId: "kitchen@okhdfc" } });
    await setMethodEnabled(org.id, "upi", false);
    view = await getPaymentSettingsView(org.id);
    expect(view.customersCanPay).toBe(false);
    expect(await resolvePaymentLink(token)).toMatchObject({ razorpayKeyId: null, upi: null });

    await setMethodEnabled(org.id, "razorpay", true);
    await setMethodEnabled(org.id, "upi", true);
    expect(await resolvePaymentLink(token)).toMatchObject({ razorpayKeyId: "rzp_test_ABCDEF1234", upi: { upiId: "kitchen@okhdfc" } });
  });
});

describe("signatures", () => {
  it("accepts a real checkout and webhook signature and rejects a forged one", () => {
    const sig = createHmac("sha256", "secret").update("order_1|pay_1").digest("hex");
    expect(verifyCheckoutSignature({ razorpayOrderId: "order_1", razorpayPaymentId: "pay_1", signature: sig }, "secret")).toBe(true);
    expect(verifyCheckoutSignature({ razorpayOrderId: "order_1", razorpayPaymentId: "pay_2", signature: sig }, "secret")).toBe(false);
    const body = '{"event":"payment.captured"}';
    const hook = createHmac("sha256", "whsec").update(body).digest("hex");
    expect(verifyWebhookSignature(body, hook, "whsec")).toBe(true);
    expect(verifyWebhookSignature(body + " ", hook, "whsec")).toBe(false);
    expect(verifyWebhookSignature(body, "short", "whsec")).toBe(false);
  });
});

describe("documents save their currency (W4 Task 3)", () => {
  it("an India kitchen's invoice, payment and receipt are INR", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const invoice = await generateInvoiceFromOrder(org.id, order.id, { actorUserId: actor.id });
    const payment = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 4000, type: "ADVANCE", method: "UPI", actorUserId: actor.id });
    const receipt = await prisma.invoice.findFirstOrThrow({ where: { organizationId: org.id, type: "RECEIPT" } });
    expect([invoice.currency, payment.currency, receipt.currency]).toEqual(["INR", "INR", "INR"]);
  });

  it("a US kitchen's are USD, and stay USD after the kitchen's currency changes", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await prisma.organization.update({ where: { id: org.id }, data: { countryCode: "US", currency: "USD" } });
    const invoice = await generateInvoiceFromOrder(org.id, order.id, { actorUserId: actor.id });
    const payment = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 4000, type: "ADVANCE", method: "CASH", actorUserId: actor.id });
    await prisma.organization.update({ where: { id: org.id }, data: { countryCode: "GB", currency: "GBP" } });
    const saved = await prisma.invoice.findMany({ where: { organizationId: org.id }, orderBy: { type: "asc" }, select: { type: true, currency: true } });
    expect(saved).toEqual([{ type: "INVOICE", currency: "USD" }, { type: "RECEIPT", currency: "USD" }]);
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } })).currency).toBe("USD");
    expect(invoice.currency).toBe("USD");
  });
});

describe("recording payments", () => {
  it("a confirmed payment drives the order's advance, balance and payment status, and makes a receipt", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 4000, type: "ADVANCE", method: "UPI", actorUserId: actor.id });
    let saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(Number(saved.advance)).toBe(4000);
    expect(Number(saved.balance)).toBe(6000);
    expect(saved.paymentStatus).toBe("PARTIALLY_PAID");
    const receipt = await prisma.invoice.findFirstOrThrow({ where: { organizationId: org.id, type: "RECEIPT" } });
    expect(receipt.number).toBe("RCT-0001");
    expect(Number(receipt.total)).toBe(4000);

    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 6000, type: "FINAL", method: "CASH", actorUserId: actor.id });
    saved = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(saved.paymentStatus).toBe("PAID");
    expect(Number(saved.balance)).toBe(0);
  });

  it("refuses an amount above the balance or below zero", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    await expect(recordPayment({ organizationId: org.id, orderId: order.id, amount: 10001, type: "FINAL", method: "CASH" })).rejects.toBeInstanceOf(PaymentError);
    await expect(recordPayment({ organizationId: org.id, orderId: order.id, amount: 0, type: "FINAL", method: "CASH" })).rejects.toBeInstanceOf(PaymentError);
    // Languages L2 (invoices, Task 6): the English stays the message; the key and its values let the web word it in the person's language.
    await expect(recordPayment({ organizationId: org.id, orderId: order.id, amount: 10001, type: "FINAL", method: "CASH" })).rejects.toMatchObject({ message: "That is more than the balance of ₹10,000.", key: "payments.errors.overBalance", params: { amount: "₹10,000" } });
    await expect(recordPayment({ organizationId: org.id, orderId: order.id, amount: 0, type: "FINAL", method: "CASH" })).rejects.toMatchObject({ message: "Enter an amount greater than zero.", key: "payments.errors.amountZero" });
  });

  it("names the key of an unapproved order and of another order's invoice", async () => {
    const a = await makeOrderWithTotal(10000);
    const b = await makeOrderWithTotal(10000);
    const other = await prisma.invoice.create({ data: { organizationId: a.org.id, orderId: a.order.id, number: "INV-X", status: "SENT", customerName: "A", businessName: "K", total: 1 } });
    await expect(assertInvoiceOfOrder(b.org.id, b.order.id, other.id)).rejects.toMatchObject({ message: "That invoice doesn't belong to this order.", key: "payments.errors.wrongInvoice" });
    await prisma.order.update({ where: { id: a.order.id }, data: { status: "PENDING_REVIEW" } });
    await expect(assertCustomerApproved(a.org.id, a.order.id)).rejects.toMatchObject({ message: "Payments can be recorded once the customer approves the menu.", key: "payments.blocked" });
    const claim = await recordPayment({ organizationId: b.org.id, orderId: b.order.id, amount: 5000, type: "PARTIAL", method: "UPI", source: "UPI_QR" });
    await recordPayment({ organizationId: b.org.id, orderId: b.order.id, amount: 6000, type: "PARTIAL", method: "CASH" });
    await expect(confirmPayment(b.org.id, claim.id)).rejects.toMatchObject({ message: "Confirming this would take the order past what it owes.", key: "payments.errors.confirmOverBalance" });
  });

  it("a UPI QR claim waits for confirmation and changes nothing until then; a rejected one never counts", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const claim = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 5000, type: "ADVANCE", method: "UPI", source: "UPI_QR" });
    expect(claim.status).toBe("PENDING");
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).advance)).toBe(0);
    expect(await prisma.invoice.count({ where: { organizationId: org.id, type: "RECEIPT" } })).toBe(0);

    await confirmPayment(org.id, claim.id, actor.id);
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).advance)).toBe(5000);

    const second = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 1000, type: "PARTIAL", method: "UPI", source: "UPI_QR" });
    await rejectPayment(org.id, second.id, actor.id);
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).advance)).toBe(5000);
    await expect(confirmPayment(org.id, second.id)).rejects.toBeInstanceOf(PaymentError);
    await expect(confirmPayment(org.id, second.id)).rejects.toMatchObject({ message: "Only a payment that is awaiting confirmation can be confirmed.", key: "payments.errors.notAwaitingConfirm" });
    await expect(rejectPayment(org.id, second.id)).rejects.toMatchObject({ message: "Only a payment that is awaiting confirmation can be rejected.", key: "payments.errors.notAwaitingReject" });
  });

  it("the same Razorpay payment id can only ever make one payment (webhook idempotency)", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    const make = () => recordPayment({ organizationId: org.id, orderId: order.id, amount: 2000, type: "ADVANCE", method: "UPI", source: "RAZORPAY", razorpayPaymentId: "pay_same" });
    await make();
    await expect(make()).rejects.toThrow();
    expect(await prisma.payment.count({ where: { organizationId: org.id } })).toBe(1);
  });

  it("a receipt for a payment at 01:00 IST carries that day's date (#120)", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    const payment = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 1000, type: "ADVANCE", method: "CASH", receivedAt: new Date("2026-11-30T19:30:00Z") });
    const item = await prisma.invoiceItem.findFirstOrThrow({ where: { invoice: { receiptForPaymentId: payment.id } } });
    expect(item.detail).toContain("1 Dec 2026");
  });

  it("another tenant cannot touch the payment or the order", async () => {
    const a = await makeOrderWithTotal(10000);
    const b = await makeOrderWithTotal(10000);
    const payment = await recordPayment({ organizationId: a.org.id, orderId: a.order.id, amount: 100, type: "ADVANCE", method: "CASH" });
    await expect(confirmPayment(b.org.id, payment.id)).rejects.toThrow();
    await expect(recordPayment({ organizationId: b.org.id, orderId: a.order.id, amount: 100, type: "ADVANCE", method: "CASH" })).rejects.toThrow();
  });
});

describe("invoices", () => {
  it("lines add up to the order total, and a second invoice for the same order is refused", async () => {
    const { org, actor, order } = await makeOrderWithTotal(12345.67);
    const invoice = await generateInvoiceFromOrder(org.id, order.id, { actorUserId: actor.id });
    expect(invoice.number).toBe("INV-0001");
    expect(Number(invoice.total)).toBe(12345.67);
    expect(invoice.items.reduce((s, i) => s + Number(i.amount), 0)).toBeCloseTo(12345.67, 2);
    expect(invoice.gstEnabled).toBe(false);
    await expect(generateInvoiceFromOrder(org.id, order.id)).rejects.toBeInstanceOf(InvoiceError);
    await expect(generateInvoiceFromOrder(org.id, order.id)).rejects.toMatchObject({ message: "This order already has invoice INV-0001.", key: "invoices.errors.alreadyInvoiced", params: { number: "INV-0001" } });
  });

  it("its refusals carry their catalog keys, the English unchanged (Languages L2 invoices, Task 6)", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000, true);
    await expect(generateInvoiceFromOrder(org.id, order.id, { gstRate: 30 })).rejects.toMatchObject({ message: "GST rate must be between 0 and 28.", key: "invoices.errors.gstRate" });
    const invoice = await generateInvoiceFromOrder(org.id, order.id);
    await recordPayment({ organizationId: org.id, orderId: order.id, invoiceId: invoice.id, amount: 100, type: "ADVANCE", method: "CASH" });
    await expect(cancelInvoice(org.id, invoice.id, actor.id)).rejects.toMatchObject({ message: "An invoice with payments on it cannot be cancelled.", key: "invoices.errors.hasPayments" });
    const empty = await makeOrderWithTotal(10000);
    await prisma.order.update({ where: { id: empty.order.id }, data: { total: 0 } });
    await expect(generateInvoiceFromOrder(empty.org.id, empty.order.id)).rejects.toMatchObject({ message: "This order has no amount yet, so there is nothing to invoice.", key: "invoices.errors.nothingToInvoice" });
  });

  it("GST is carved out of the inclusive total: CGST+SGST or IGST, and the total never changes", async () => {
    const { org, order } = await makeOrderWithTotal(10500, true);
    const invoice = await generateInvoiceFromOrder(org.id, order.id, { gstRate: 5 });
    expect(Number(invoice.taxableValue)).toBe(10000);
    expect(Number(invoice.cgst)).toBe(250);
    expect(Number(invoice.sgst)).toBe(250);
    expect(Number(invoice.igst)).toBe(0);
    expect(Number(invoice.total)).toBe(10500);
    expect(invoice.businessGstNumber).toBe("29ABCDE1234F1Z5");

    const other = await makeOrderWithTotal(10500, true);
    const igst = await generateInvoiceFromOrder(other.org.id, other.order.id, { gstRate: 5, gstType: "IGST" });
    expect(Number(igst.igst)).toBe(500);
    expect(Number(igst.cgst) + Number(igst.sgst)).toBe(0);
  });

  it("the invoice status follows the confirmed payments and sending marks it Sent", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const invoice = await generateInvoiceFromOrder(org.id, order.id);
    expect(invoice.status).toBe("DRAFT");
    const sent = await sendInvoiceDocument(org.id, invoice.id, actor.id);
    expect(sent.url).toContain("/invoice/");
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("SENT");
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 3000, type: "ADVANCE", method: "CASH" });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PARTIALLY_PAID");
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 7000, type: "FINAL", method: "CASH" });
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("PAID");
    expect(await prisma.notification.count({ where: { organizationId: org.id, event: "invoice.sent" } })).toBe(1);
  });

  it("a cancelled invoice is never sent to the customer", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const invoice = await generateInvoiceFromOrder(org.id, order.id);
    await cancelInvoice(org.id, invoice.id, actor.id);
    await expect(sendInvoiceDocument(org.id, invoice.id, actor.id)).rejects.toThrow(InvoiceError);
    expect(await prisma.notification.count({ where: { organizationId: org.id, event: "invoice.sent" } })).toBe(0);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).status).toBe("CANCELLED");
  });
});

describe("payment links", () => {
  it("an advance link uses the kitchen's advance percentage; the page resolves with the kitchen's own options", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await saveAdvancePercent(org.id, 30);
    await saveUpi(org.id, { upiId: "kitchen@okhdfc", payeeName: "Kitchen" });
    const { link, url } = await createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "ADVANCE", actorUserId: actor.id });
    expect(Number(link.amount)).toBe(3000);
    const resolved = await resolvePaymentLink(url.split("/pay/")[1]);
    expect(resolved).toMatchObject({ amount: 3000, balance: 10000, razorpayKeyId: null, upi: { upiId: "kitchen@okhdfc" } });
  });

  it("balance and custom links respect the balance, and a link stops working once the order is paid", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 4000, type: "ADVANCE", method: "CASH" });
    const balanceLink = await createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "BALANCE" });
    expect(Number(balanceLink.link.amount)).toBe(6000);
    expect(balanceLink.link.type).toBe("FINAL");
    await expect(createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "CUSTOM", amount: 6001 })).rejects.toBeInstanceOf(PaymentError);
    const token = balanceLink.url.split("/pay/")[1];
    expect(await resolvePaymentLink(token)).not.toBeNull();
    await expect(createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "CUSTOM", amount: 6001 })).rejects.toMatchObject({ message: "That is more than the balance of ₹6,000.", key: "payments.errors.overBalance", params: { amount: "₹6,000" } });
    await expect(createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "CUSTOM", amount: 0 })).rejects.toMatchObject({ key: "payments.errors.amountZero" });
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 6000, type: "FINAL", method: "CASH" });
    expect(await resolvePaymentLink(token)).toBeNull();
    await expect(createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "BALANCE" })).rejects.toMatchObject({ message: "This order is already paid in full.", key: "payments.errors.paidInFull" });
  });

  it("a link token resolves only to its own tenant's link, and a wrong token to nothing", async () => {
    const a = await makeOrderWithTotal(10000);
    const { url } = await createPaymentLink({ organizationId: a.org.id, orderId: a.order.id, kind: "BALANCE" });
    const token = url.split("/pay/")[1];
    expect((await resolveToken(token))?.organizationId).toBe(a.org.id);
    expect(await resolvePaymentLink("not-a-token")).toBeNull();
  });
});

describe("GST settings (Payments page, AJ 2026-10-10)", () => {
  it("start at 5% CGST + SGST, save the number, switch, rate and type, and reject bad input", async () => {
    const { org } = await makeOrderWithTotal();
    expect((await getPaymentSettingsView(org.id)).gst).toEqual({ number: "", showOnInvoices: false, rate: 5, type: "CGST_SGST" });
    await saveGstSettings(org.id, { number: "29abcde1234f1z5", showOnInvoices: true, rate: 12, type: "IGST" });
    expect((await getPaymentSettingsView(org.id)).gst).toEqual({ number: "29ABCDE1234F1Z5", showOnInvoices: true, rate: 12, type: "IGST" });
    await expect(saveGstSettings(org.id, { number: "bad", showOnInvoices: false, rate: 5, type: "CGST_SGST" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(saveGstSettings(org.id, { number: "", showOnInvoices: false, rate: 40, type: "CGST_SGST" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(saveGstSettings(org.id, { number: "", showOnInvoices: false, rate: 5, type: "VAT" })).rejects.toBeInstanceOf(PaymentSettingsError);
    await expect(saveGstSettings(org.id, { number: "", showOnInvoices: true, rate: 5, type: "IGST" })).rejects.toBeInstanceOf(PaymentSettingsError);
  });

  it("the saved rate and type are the defaults for a new invoice, and a manual rate still overrides them", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000, true);
    await saveGstSettings(org.id, { number: "29ABCDE1234F1Z5", showOnInvoices: true, rate: 12, type: "IGST" });
    const invoice = await generateInvoiceFromOrder(org.id, order.id, { actorUserId: actor.id });
    expect([Number(invoice.gstRate), invoice.gstType, Number(invoice.igst)]).toEqual([12, "IGST", 1071.43]);
    await prisma.invoice.update({ where: { id: invoice.id }, data: { status: "CANCELLED" } });
    const manual = await generateInvoiceFromOrder(org.id, order.id, { gstRate: 18, gstType: "CGST_SGST", actorUserId: actor.id });
    expect([Number(manual.gstRate), manual.gstType]).toEqual([18, "CGST_SGST"]);
  });
});

describe("the invoice is created when the order is sent to the kitchen (AJ, 2026-10-10)", () => {
  it("creates a Draft once, with the saved GST defaults, and does nothing the second time", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000, true);
    await saveGstSettings(org.id, { number: "29ABCDE1234F1Z5", showOnInvoices: true, rate: 12, type: "CGST_SGST" });
    const invoice = await createInvoiceOnKitchenHandoff(org.id, order.id, actor.id);
    expect(invoice).toMatchObject({ status: "DRAFT", type: "INVOICE" });
    expect(Number(invoice?.gstRate)).toBe(12);
    expect(Number(invoice?.total)).toBe(10000);
    expect(await createInvoiceOnKitchenHandoff(org.id, order.id, actor.id)).toBeNull();
    expect(await prisma.invoice.count({ where: { orderId: order.id, type: "INVOICE" } })).toBe(1);
  });

  it("is skipped when switched off, when there is no amount, and for a cancelled order; a cancelled invoice can be replaced", async () => {
    const off = await makeOrderWithTotal();
    await setAutoInvoice(off.org.id, false);
    expect(await createInvoiceOnKitchenHandoff(off.org.id, off.order.id, off.actor.id)).toBeNull();

    const empty = await makeOrderWithTotal(0);
    expect(await createInvoiceOnKitchenHandoff(empty.org.id, empty.order.id, empty.actor.id)).toBeNull();

    const cancelled = await makeOrderWithTotal();
    await prisma.order.update({ where: { id: cancelled.order.id }, data: { status: "CANCELLED" } });
    expect(await createInvoiceOnKitchenHandoff(cancelled.org.id, cancelled.order.id, cancelled.actor.id)).toBeNull();

    const replaced = await makeOrderWithTotal();
    const first = await createInvoiceOnKitchenHandoff(replaced.org.id, replaced.order.id, replaced.actor.id);
    await prisma.invoice.update({ where: { id: first!.id }, data: { status: "CANCELLED" } });
    expect(await createInvoiceOnKitchenHandoff(replaced.org.id, replaced.order.id, replaced.actor.id)).not.toBeNull();
  });

  it("emails the invoice once the hand-off has committed, and marks it Sent", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const afterCommit: AfterCommit = [];
    const invoice = await createInvoiceOnKitchenHandoff(org.id, order.id, actor.id, undefined, afterCommit);
    expect(afterCommit).toHaveLength(1);
    // Nothing goes out until the queue runs (after the transaction commits).
    expect(await prisma.notification.count({ where: { organizationId: org.id, event: "invoice.sent" } })).toBe(0);
    await afterCommit[0]();
    expect(await prisma.notification.count({ where: { organizationId: org.id, event: "invoice.sent" } })).toBe(1);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice!.id } })).status).toBe("SENT");
  });

  it("stays a Draft, unsent, when the customer has no email or the Invoice email is switched off", async () => {
    const off = await makeOrderWithTotal(10000);
    await setChannelMessages(off.org.id, "email", { invoice: false });
    const queue: AfterCommit = [];
    const offInvoice = await createInvoiceOnKitchenHandoff(off.org.id, off.order.id, off.actor.id, undefined, queue);
    await queue[0]();
    expect(await prisma.notification.count({ where: { organizationId: off.org.id, event: "invoice.sent" } })).toBe(0);
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: offInvoice!.id } })).status).toBe("DRAFT");

    const noEmail = await makeOrderWithTotal(10000);
    await prisma.customer.updateMany({ where: { organizationId: noEmail.org.id }, data: { email: null } });
    const queue2: AfterCommit = [];
    const invoice = await createInvoiceOnKitchenHandoff(noEmail.org.id, noEmail.order.id, noEmail.actor.id, undefined, queue2);
    await prisma.invoice.update({ where: { id: invoice!.id }, data: { customerEmail: null } });
    await queue2[0]();
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: invoice!.id } })).status).toBe("DRAFT");
  });

  it("never throws: a failure is logged and the hand-off carries on", async () => {
    const { org, actor } = await makeOrderWithTotal();
    expect(await createInvoiceOnKitchenHandoff(org.id, "no-such-order", actor.id)).toBeNull();
  });
});

describe("payments added on the New Order page are recorded when the order is saved (AJ, 2026-10-14)", () => {
  it("reads the form's list and refuses what is malformed", () => {
    expect(parseStagedPayments(undefined)).toEqual([]);
    expect(parseStagedPayments(JSON.stringify([{ amount: "3000.456", type: "ADVANCE", method: "UPI", receivedAt: "2026-10-14", reference: "R1", sendReceipt: true }]))).toEqual([
      { amount: 3000.46, type: "ADVANCE", method: "UPI", receivedAt: "2026-10-14", reference: "R1", sendReceipt: true },
    ]);
    expect(() => parseStagedPayments("{not json")).toThrow(PaymentError);
    expect(() => parseStagedPayments(JSON.stringify([{ amount: 0, type: "ADVANCE", method: "UPI" }]))).toThrow(/greater than zero/);
    expect(() => parseStagedPayments(JSON.stringify([{ amount: 5, type: "NOPE", method: "UPI" }]))).toThrow(/type and method/);
    const thrown = (raw: string) => {
      try {
        parseStagedPayments(raw);
      } catch (error) {
        return error;
      }
    };
    expect(thrown("{not json")).toMatchObject({ key: "payments.errors.unreadable" });
    expect(thrown("{}")).toMatchObject({ key: "payments.errors.unreadable" });
    expect(thrown(JSON.stringify([{ amount: 0, type: "ADVANCE", method: "UPI" }]))).toMatchObject({ key: "payments.errors.amountZeroEach" });
    expect(thrown(JSON.stringify([{ amount: 5, type: "NOPE", method: "UPI" }]))).toMatchObject({ key: "payments.errors.typeMethodEach" });
  });

  it("records each as a confirmed payment, in order, and the order follows", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const recorded = await recordStagedPayments(org.id, order.id, parseStagedPayments(JSON.stringify([
      { amount: 3000, type: "ADVANCE", method: "UPI", reference: "U1", sendReceipt: true },
      { amount: 2000, type: "PARTIAL", method: "CASH" },
    ])), actor.id);
    expect(recorded.map((r) => r.sendReceipt)).toEqual([true, false]);
    const payments = await prisma.payment.findMany({ where: { orderId: order.id }, orderBy: { createdAt: "asc" }, include: { receipt: true } });
    expect(payments.map((p) => [Number(p.amount), p.type, p.method, p.status])).toEqual([[3000, "ADVANCE", "UPI", "CONFIRMED"], [2000, "PARTIAL", "CASH", "CONFIRMED"]]);
    expect(payments.every((p) => p.receipt?.number.startsWith("RCT-"))).toBe(true);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect([Number(after.advance), Number(after.balance), after.paymentStatus]).toEqual([5000, 5000, "PARTIALLY_PAID"]);
  });

  it("stops at a payment the order cannot take; the ones before it stay", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await expect(recordStagedPayments(org.id, order.id, [{ amount: 6000, type: "ADVANCE", method: "CASH" }, { amount: 6000, type: "PARTIAL", method: "CASH" }], actor.id)).rejects.toThrow(/more than the balance/);
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
  });
});

describe("the advance is recorded as a real payment (AJ, 2026-10-10)", () => {
  it("an advance with a method books a confirmed Advance payment and a receipt, and the order follows", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    expect(await recordInitialAdvance(org.id, order.id, { amount: 3000, paidInFull: false, method: "UPI", reference: "UPI-123" }, actor.id)).toBeNull();
    const payments = await prisma.payment.findMany({ where: { orderId: order.id }, include: { receipt: true } });
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ type: "ADVANCE", method: "UPI", status: "CONFIRMED", reference: "UPI-123" });
    expect(payments[0].receipt?.number).toMatch(/^RCT-/);
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect([Number(after.advance), Number(after.balance), after.paymentStatus]).toEqual([3000, 7000, "PARTIALLY_PAID"]);
  });

  it("a later payment adds to the advance instead of replacing it", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await recordInitialAdvance(org.id, order.id, { amount: 5000, paidInFull: false, method: "CASH" }, actor.id);
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 2000, type: "PARTIAL", method: "CASH", actorUserId: actor.id });
    const after = await prisma.order.findUniqueOrThrow({ where: { id: order.id } });
    expect([Number(after.advance), Number(after.balance)]).toEqual([7000, 3000]);
  });

  it("'Paid' records the whole balance as the final payment, an advance above the total is refused, and nothing is recorded for zero", async () => {
    const paid = await makeOrderWithTotal(10000);
    expect(await recordInitialAdvance(paid.org.id, paid.order.id, { amount: 0, paidInFull: true, method: "CARD" }, paid.actor.id)).toBeNull();
    const payment = await prisma.payment.findFirstOrThrow({ where: { orderId: paid.order.id } });
    expect([Number(payment.amount), payment.type, payment.method]).toEqual([10000, "FINAL", "CARD"]);
    expect((await prisma.order.findUniqueOrThrow({ where: { id: paid.order.id } })).paymentStatus).toBe("PAID");

    const over = await makeOrderWithTotal(10000);
    expect(await recordInitialAdvance(over.org.id, over.order.id, { amount: 20000, paidInFull: false }, over.actor.id)).toMatch(/more than the balance/);
    expect(await prisma.payment.count({ where: { orderId: over.order.id } })).toBe(0);

    const none = await makeOrderWithTotal(10000);
    expect(await recordInitialAdvance(none.org.id, none.order.id, { amount: 0, paidInFull: false }, none.actor.id)).toBeNull();
    expect(await prisma.payment.count({ where: { orderId: none.order.id } })).toBe(0);
  });

  it("an unknown method falls back to cash", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await recordInitialAdvance(org.id, order.id, { amount: 1000, paidInFull: false, method: "BITCOIN" }, actor.id);
    expect((await prisma.payment.findFirstOrThrow({ where: { orderId: order.id } })).method).toBe("CASH");
  });
});

describe("what the customer's link shows about payments", () => {
  it("lists a waiting UPI claim as awaiting (not paid), turns it into received once the kitchen confirms it, and follows the balance", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const claim = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 3000, type: "ADVANCE", method: "UPI", source: "UPI_QR", status: "PENDING", reference: "UTR1234" });

    const waiting = await getCustomerPaymentView(org.id, order.id);
    expect(waiting).toMatchObject({ paid: 0, awaiting: 3000, balance: Number(order.total) });
    expect(waiting.payments).toEqual([expect.objectContaining({ amount: 3000, status: "PENDING", method: "UPI", reference: "UTR1234" })]);

    // Every payment carries a reference: the typed one, else the Razorpay id, else its own short id.
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 100, type: "PARTIAL", method: "CASH" });
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 100, type: "PARTIAL", method: "CARD", source: "RAZORPAY", razorpayPaymentId: "pay_Abc123" });
    const refs = (await getCustomerPaymentView(org.id, order.id)).payments.map((p) => p.reference);
    expect(refs).toContain("UTR1234");
    expect(refs).toContain("pay_Abc123");
    expect(refs.filter((r) => /^PAY-[0-9A-Z]{8}$/.test(r))).toHaveLength(1);

    await confirmPayment(org.id, claim.id, actor.id);
    const received = await getCustomerPaymentView(org.id, order.id);
    expect(received).toMatchObject({ paid: 3200, awaiting: 0, balance: Number(order.total) - 3200 });
    expect(received.payments.find((p) => p.reference === "UTR1234")).toMatchObject({ status: "CONFIRMED" });
  });
});

describe("a confirm that stopped half-way is finished on the retry (#122)", () => {
  // The state a crash right after the claim leaves: the payment says CONFIRMED, but the order totals and the receipt were never done.
  async function halfConfirmed(source: "RAZORPAY" | "UPI_QR") {
    const made = await makeOrderWithTotal(10000);
    const payment = await recordPayment({ organizationId: made.org.id, orderId: made.order.id, amount: 2000, type: "ADVANCE", method: "UPI", source, status: "PENDING", razorpayOrderId: source === "RAZORPAY" ? `order_half_${made.order.id}` : undefined });
    await prisma.payment.update({ where: { id: payment.id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
    return { ...made, payment };
  }
  const receipts = (paymentId: string) => prisma.invoice.count({ where: { receiptForPaymentId: paymentId } });
  const balance = async (orderId: string) => Number((await prisma.order.findUniqueOrThrow({ where: { id: orderId } })).balance);

  it("a Razorpay payment left CONFIRMED without its receipt is completed when the webhook retries", async () => {
    const { org, order, payment } = await halfConfirmed("RAZORPAY");
    await confirmRazorpayPayment(org.id, payment.razorpayOrderId!, "pay_half", "upi", 200000);
    expect(await receipts(payment.id)).toBe(1);
    expect(await balance(order.id)).toBe(8000);
  });

  it("a UPI claim left CONFIRMED without its receipt is completed on the next Confirm", async () => {
    const { org, actor, order, payment } = await halfConfirmed("UPI_QR");
    await confirmPayment(org.id, payment.id, actor.id);
    expect(await receipts(payment.id)).toBe(1);
    expect(await balance(order.id)).toBe(8000);
  });

  it("confirming twice changes nothing the second time", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const claim = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 3000, type: "ADVANCE", method: "UPI", source: "UPI_QR" });
    await confirmPayment(org.id, claim.id, actor.id);
    await confirmPayment(org.id, claim.id, actor.id);
    expect(await receipts(claim.id)).toBe(1);
    expect(await balance(order.id)).toBe(7000);
  });

  it("two retries at once make one receipt and neither fails", async () => {
    const { org, payment } = await halfConfirmed("RAZORPAY");
    const retry = () => confirmRazorpayPayment(org.id, payment.razorpayOrderId!, "pay_half", "upi", 200000);
    await expect(Promise.all([retry(), retry()])).resolves.toHaveLength(2);
    expect(await receipts(payment.id)).toBe(1);
  });
});

describe("one payment at a time per order (#123)", () => {
  const confirmedSum = async (orderId: string) => (await prisma.payment.findMany({ where: { orderId, status: "CONFIRMED" } })).reduce((sum, p) => sum + Number(p.amount), 0);

  it("two payments recorded at the same moment cannot take the order past its total", async () => {
    const { org, order } = await makeOrderWithTotal(1000);
    const pay = () => recordPayment({ organizationId: org.id, orderId: order.id, amount: 600, type: "PARTIAL", method: "CASH", status: "CONFIRMED" });
    const results = await Promise.allSettled([pay(), pay()]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(PaymentError);
    expect(await confirmedSum(order.id)).toBe(600);
  });

  it("two people confirming the same claim at once both see it confirmed, not an overpay error", async () => {
    const { org, actor, order } = await makeOrderWithTotal(1000);
    const claim = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 1000, type: "FINAL", method: "UPI", source: "UPI_QR" });
    const results = await Promise.allSettled([confirmPayment(org.id, claim.id, actor.id), confirmPayment(org.id, claim.id, actor.id)]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(await prisma.invoice.count({ where: { receiptForPaymentId: claim.id } })).toBe(1);
  });

  it("two UPI claims confirmed at the same moment cannot overpay", async () => {
    const { org, actor, order } = await makeOrderWithTotal(1000);
    const claim = () => recordPayment({ organizationId: org.id, orderId: order.id, amount: 600, type: "PARTIAL", method: "UPI", source: "UPI_QR" });
    const [a, b] = [await claim(), await claim()];
    const results = await Promise.allSettled([confirmPayment(org.id, a.id, actor.id), confirmPayment(org.id, b.id, actor.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);
    expect(await confirmedSum(order.id)).toBe(600);
  });
});

describe("a customer who pays twice (two open checkouts)", () => {
  it("both payments are kept, and the team is told the order got more than its total, once", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: actor.id, role: "owner", createdAt: new Date() } });
    // The link opened from email and from WhatsApp: each Pay click makes its own Razorpay order, and both get captured.
    for (const id of ["order_dbl1", "order_dbl2"]) await recordPayment({ organizationId: org.id, orderId: order.id, amount: 10000, type: "FINAL", method: "UPI", source: "RAZORPAY", status: "PENDING", razorpayOrderId: id });
    await confirmRazorpayPayment(org.id, "order_dbl1", "pay_dbl1", "upi", 1000000);
    expect(await prisma.notification.count({ where: { organizationId: org.id, event: "payment.overpaid" } })).toBe(0); // the first payment is just paid in full
    await confirmRazorpayPayment(org.id, "order_dbl2", "pay_dbl2", "upi", 1000000);
    await confirmRazorpayPayment(org.id, "order_dbl2", "pay_dbl2", "upi", 1000000); // the webhook arrives again: no second warning

    expect(await prisma.payment.count({ where: { orderId: order.id, status: "CONFIRMED" } })).toBe(2);
    const warned = await prisma.notification.findMany({ where: { organizationId: org.id, event: "payment.overpaid", channel: "IN_APP" }, select: { payload: true } });
    expect(warned).toHaveLength(1);
    expect(warned[0]!.payload).toMatchObject({ textKey: "paymentOverpaid", title: "Paid more than the order total", message: expect.stringContaining("₹20,000") });
  }, 20_000);
});

describe("money safety (issues 75, 79, 81, 86)", () => {
  it("a Razorpay retry after a failed attempt on the same order is still recorded (75)", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    const row = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 2000, type: "ADVANCE", method: "UPI", source: "RAZORPAY", status: "PENDING", razorpayOrderId: "order_retry" });
    await failRazorpayPayment(org.id, "order_retry");
    expect((await prisma.payment.findUniqueOrThrow({ where: { id: row.id } })).status).toBe("FAILED");
    const confirmed = await confirmRazorpayPayment(org.id, "order_retry", "pay_retry", "upi", 200000);
    expect(confirmed).toMatchObject({ status: "CONFIRMED", razorpayPaymentId: "pay_retry" });
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).advance)).toBe(2000);
    expect(await prisma.invoice.count({ where: { organizationId: org.id, type: "RECEIPT" } })).toBe(1);
  }, 20_000);

  it("an opened Razorpay checkout is not 'awaiting' and staff can't confirm it (79)", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    const opened = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 2000, type: "ADVANCE", method: "UPI", source: "RAZORPAY", status: "PENDING", razorpayOrderId: "order_abandoned" });
    await recordPayment({ organizationId: org.id, orderId: order.id, amount: 500, type: "PARTIAL", method: "UPI", source: "UPI_QR" });
    expect((await getCustomerPaymentView(org.id, order.id)).awaiting).toBe(500);
    await expect(confirmPayment(org.id, opened.id)).rejects.toBeInstanceOf(PaymentError);
    await expect(rejectPayment(org.id, opened.id)).rejects.toBeInstanceOf(PaymentError);
    await expect(confirmPayment(org.id, opened.id)).rejects.toMatchObject({ message: "Only a UPI payment the customer reported can be confirmed here.", key: "payments.errors.notUpiConfirm" });
    await expect(rejectPayment(org.id, opened.id)).rejects.toMatchObject({ message: "Only a UPI payment the customer reported can be rejected here.", key: "payments.errors.notUpiReject" });
  });

  it("two confirms of the same UPI claim at once make one receipt and one audit entry (81)", async () => {
    const { org, actor, order } = await makeOrderWithTotal(10000);
    const claim = await recordPayment({ organizationId: org.id, orderId: order.id, amount: 3000, type: "ADVANCE", method: "UPI", source: "UPI_QR" });
    await Promise.all([confirmPayment(org.id, claim.id, actor.id), confirmPayment(org.id, claim.id, actor.id)]);
    expect(await prisma.invoice.count({ where: { organizationId: org.id, type: "RECEIPT" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { organizationId: org.id, action: "payment.confirm" } })).toBe(1);
    expect(Number((await prisma.order.findUniqueOrThrow({ where: { id: order.id } })).advance)).toBe(3000);
  });

  it("a payment link stops asking once it has been paid (86)", async () => {
    const { org, order } = await makeOrderWithTotal(10000);
    const { link, url } = await createPaymentLink({ organizationId: org.id, orderId: order.id, kind: "CUSTOM", amount: 4000 });
    const token = url.split("/pay/")[1];
    await recordPayment({ organizationId: org.id, orderId: order.id, paymentLinkId: link.id, amount: 1000, type: link.type, method: "UPI", source: "UPI_QR", status: "CONFIRMED" });
    expect(await resolvePaymentLink(token)).not.toBeNull();
    await recordPayment({ organizationId: org.id, orderId: order.id, paymentLinkId: link.id, amount: 3000, type: link.type, method: "UPI", source: "UPI_QR", status: "CONFIRMED" });
    expect(await resolvePaymentLink(token)).toBeNull();
  });
});
