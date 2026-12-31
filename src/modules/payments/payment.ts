import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import { confirmedPaidForOrder, nextInvoiceNumber, syncInvoiceStatuses } from "@/modules/invoices/invoice";
import { countryOf } from "@platterly/contract/country";
import { PAYMENT_BLOCKED_TEXT, customerHasApproved, derivePaymentState, paymentMethodsFor, round2, roundCash } from "./payment-math";
import { longDay } from "@/modules/invoices/invoice-format";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { orderLocationId } from "@/modules/locations/locations";
import { businessOnInvoice } from "./tax-settings";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { docMoney } from "@/lib/money/format";
import type { PaymentMethod, PaymentSource, PaymentType } from "@/generated/prisma/enums";
import type { Prisma } from "@/generated/prisma/client";
import { KeyedError } from "@/lib/errors";

// Keyed (Languages L2): `message` stays the English the mobile API and the customer's pages show; the web's actions word the key in the person's language.
export class PaymentError extends KeyedError {}

export function overBalanceError(balance: number, currency: string) {
  const amount = docMoney(currency)(balance, "upTo2");
  return new PaymentError(`That is more than the balance of ${amount}.`, { key: "payments.errors.overBalance", params: { amount } });
}

/**
 * Re-derives an order's money fields from its CONFIRMED payments. Until an order has one, the
 * values typed on the order form (advance, payment status) stay as they are.
 */
export async function syncOrderPayments(orderId: string) {
  const order = await prisma.order.findUniqueOrThrow({ where: { id: orderId }, select: { total: true } });
  const confirmed = await prisma.payment.count({ where: { orderId, status: "CONFIRMED" } });
  if (confirmed > 0) {
    const paid = await confirmedPaidForOrder(orderId);
    const total = Number(order.total);
    await prisma.order.update({
      where: { id: orderId },
      data: { advance: paid, balance: round2(total - paid), paymentStatus: derivePaymentState(total, paid) },
    });
  }
  await syncInvoiceStatuses(orderId);
}

/** Holds the order row until the caller's transaction ends. The balance is then read through the global client: it sees only committed rows, and the lock orders the writers. */
async function lockOrder(tx: Prisma.TransactionClient, orderId: string) {
  await tx.$queryRaw`SELECT id FROM "order" WHERE id = ${orderId} FOR UPDATE`;
}

export async function orderBalance(organizationId: string, orderId: string) {
  const order = await prisma.order.findFirstOrThrow({ where: { id: orderId, organizationId }, select: { total: true, orderNumber: true } });
  const paid = await confirmedPaidForOrder(orderId);
  const total = Number(order.total);
  return { total, paid, balance: Math.max(round2(total - paid), 0), orderNumber: order.orderNumber };
}

export interface CustomerPaymentView {
  total: number;
  /** Confirmed by the kitchen. */
  paid: number;
  /** Claimed by the customer (a UPI transaction number) and waiting for the kitchen to match it. */
  awaiting: number;
  balance: number;
  payments: { id: string; amount: number; method: PaymentMethod; type: PaymentType; status: "PENDING" | "CONFIRMED" | "FAILED"; at: string; reference: string }[];
}

/** A reference every payment can be quoted by: what was typed or paid with (UPI transaction number, Razorpay id), else the payment's own short id. */
export function paymentReference(row: { id: string; reference: string | null; razorpayPaymentId: string | null }): string {
  return row.reference?.trim() || row.razorpayPaymentId || `PAY-${row.id.slice(-8).toUpperCase()}`;
}

/** What the customer's link shows about the money on their order: every payment with its state, so a UPI claim is never invisible. */
export async function getCustomerPaymentView(organizationId: string, orderId: string): Promise<CustomerPaymentView> {
  const [order, rows] = await Promise.all([
    prisma.order.findFirstOrThrow({ where: { id: orderId, organizationId }, select: { total: true } }),
    prisma.payment.findMany({ where: { organizationId, orderId }, orderBy: { receivedAt: "desc" }, take: 20 }),
  ]);
  const total = Number(order.total);
  const paid = await confirmedPaidForOrder(orderId);
  // Only a UPI claim is money waiting on the kitchen; a PENDING Razorpay row is just a checkout that was opened.
  const awaiting = round2(rows.filter((row) => row.status === "PENDING" && row.source === "UPI_QR").reduce((acc, row) => acc + Number(row.amount), 0));
  return {
    total,
    paid,
    awaiting,
    balance: Math.max(round2(total - paid), 0),
    payments: rows.map((row) => ({ id: row.id, amount: Number(row.amount), method: row.method, type: row.type, status: row.status, at: (row.confirmedAt ?? row.receivedAt).toISOString(), reference: paymentReference(row) })),
  };
}

/**
 * The team may take money, or send a payment link, only once the customer has approved the menu and price. Called by the team's
 * Record Payment and Create Payment Link actions; recordPayment itself is not blocked, because Razorpay and UPI payments arrive
 * from the customer's own approval page, and refunds and corrections are not affected.
 */
export async function assertCustomerApproved(organizationId: string, orderId: string) {
  const order = await prisma.order.findFirstOrThrow({ where: { id: orderId, organizationId }, select: { status: true } });
  if (!customerHasApproved(order.status)) throw new PaymentError(PAYMENT_BLOCKED_TEXT, { key: "payments.blocked" });
}

export interface RecordPaymentInput {
  organizationId: string;
  orderId: string;
  amount: number;
  type: PaymentType;
  method: PaymentMethod;
  source?: PaymentSource;
  /** MANUAL and RAZORPAY payments are confirmed on the spot, a UPI QR claim waits for the team. */
  status?: "PENDING" | "CONFIRMED";
  receivedAt?: Date;
  reference?: string;
  note?: string;
  invoiceId?: string | null;
  paymentLinkId?: string | null;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  actorUserId?: string;
}

/** A payment may only be filed under an invoice of the same kitchen and the same order (the id can come from a browser or the API). */
export async function assertInvoiceOfOrder(organizationId: string, orderId: string, invoiceId: string | null | undefined) {
  if (!invoiceId) return;
  if ((await prisma.invoice.count({ where: { id: invoiceId, organizationId, orderId } })) === 0) throw new PaymentError("That invoice doesn't belong to this order.", { key: "payments.errors.wrongInvoice" });
}

export async function recordPayment(input: RecordPaymentInput) {
  const amount = round2(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new PaymentError("Enter an amount greater than zero.", { key: "payments.errors.amountZero" });
  const source = input.source ?? "MANUAL";
  const status = input.status ?? (source === "UPI_QR" ? "PENDING" : "CONFIRMED");
  const [{ currency }, { countryCode }] = await Promise.all([getKitchenMoney(input.organizationId), prisma.organization.findUniqueOrThrow({ where: { id: input.organizationId }, select: { countryCode: true } })]);
  if (!paymentMethodsFor(countryCode).includes(input.method)) throw new PaymentError("That payment method is not offered in your country.", { key: "payments.errors.methodNotOffered" });
  // One payment at a time per order: the balance check and the save share a lock on the order row, so two payments made at the
  // same moment cannot both pass the check and overpay it (#123). Confirming a UPI claim takes the same lock.
  const payment = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, input.orderId);
    const { balance } = await orderBalance(input.organizationId, input.orderId);
    await assertInvoiceOfOrder(input.organizationId, input.orderId, input.invoiceId);
    // Cash that settles the bill rounded to the country's step (CA, AU) is saved as the exact bill, with what was handed over in the
    // note, so the order, invoice and reports stay to the cent (W8 Task 6, Sharath 2026-12-31). Cards and part payments never round.
    const step = countryOf(countryCode).cashRoundTo;
    const rounded = input.method === "CASH" && step !== null && amount !== balance && amount === roundCash(balance, step);
    const saved = rounded ? balance : amount;
    const note = [input.note?.trim(), rounded ? `Cash rounded: received ${docMoney(currency)(amount, "exact")}` : ""].filter(Boolean).join(" · ") || null;
    if (saved > balance + 0.005) throw overBalanceError(balance, currency);
    return tx.payment.create({
      data: {
        organizationId: input.organizationId,
        orderId: input.orderId,
        invoiceId: input.invoiceId ?? null,
        paymentLinkId: input.paymentLinkId ?? null,
        amount: saved,
        currency,
        type: input.type,
        method: input.method,
        source,
        status,
        receivedAt: input.receivedAt ?? new Date(),
        reference: input.reference?.trim() || null,
        note,
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: input.razorpayPaymentId,
        recordedByUserId: input.actorUserId,
        confirmedAt: status === "CONFIRMED" ? new Date() : null,
      },
    });
  });
  if (status === "CONFIRMED") {
    await syncOrderPayments(input.orderId);
    await issueReceipt(input.organizationId, payment.id);
  }
  await audit({
    organizationId: input.organizationId,
    actorUserId: input.actorUserId,
    action: "payment.record",
    recordType: "Payment",
    recordId: payment.id,
    after: { amount: Number(payment.amount), status, source, method: input.method },
  });
  return payment;
}

const ADVANCE_METHODS: PaymentMethod[] = ["CASH", "UPI", "CARD", "NET_BANKING", "BANK_TRANSFER"];

/**
 * The advance collected up front, recorded as a real payment (AJ, 2026-10-10) so it shows as paid on the order, the invoice and the
 * receipts, instead of staying a bare number that the first recorded payment would overwrite. "Paid in full" records the whole
 * balance as the final payment. Returns a message when it could not be recorded (the order is already saved), otherwise null.
 */
export async function recordInitialAdvance(
  organizationId: string,
  orderId: string,
  input: { amount: number; paidInFull: boolean; method?: string | null; reference?: string | null },
  actorUserId?: string,
): Promise<string | null> {
  if (input.amount <= 0 && !input.paidInFull) return null;
  try {
    const { balance } = await orderBalance(organizationId, orderId);
    const amount = input.paidInFull ? balance : round2(input.amount);
    if (amount <= 0) return null;
    const method = ADVANCE_METHODS.find((m) => m === input.method) ?? "CASH";
    await recordPayment({
      organizationId,
      orderId,
      amount,
      type: input.paidInFull || amount >= balance - 0.005 ? "FINAL" : "ADVANCE",
      method,
      reference: input.reference ?? undefined,
      actorUserId,
    });
    return null;
  } catch (error) {
    return error instanceof PaymentError ? error.message : "Something went wrong.";
  }
}

const STAGED_TYPES: PaymentType[] = ["ADVANCE", "PARTIAL", "FINAL"];

/** A payment collected on the New Order page, before the order exists; it is recorded when the order is saved (AJ, 2026-10-14). */
export interface StagedPayment {
  amount: number;
  type: PaymentType;
  method: PaymentMethod;
  receivedAt?: string;
  reference?: string;
  sendReceipt?: boolean;
}

/** The staged payments as the form sends them (a JSON list). Anything malformed is refused with a message a person can read. */
export function parseStagedPayments(raw: string | null | undefined): StagedPayment[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    throw new PaymentError("The payments on this order could not be read. Please add them again.", { key: "payments.errors.unreadable" });
  }
  if (!Array.isArray(list) || list.length > 20) throw new PaymentError("The payments on this order could not be read. Please add them again.", { key: "payments.errors.unreadable" });
  return list.map((item) => {
    const row = item as Partial<StagedPayment>;
    const amount = round2(Number(row.amount));
    if (!Number.isFinite(amount) || amount <= 0) throw new PaymentError("Enter an amount greater than zero for each payment.", { key: "payments.errors.amountZeroEach" });
    if (!STAGED_TYPES.includes(row.type as PaymentType) || !ADVANCE_METHODS.includes(row.method as PaymentMethod)) throw new PaymentError("Choose a payment type and method for each payment.", { key: "payments.errors.typeMethodEach" });
    const receivedAt = typeof row.receivedAt === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.receivedAt) ? row.receivedAt : undefined;
    return { amount, type: row.type as PaymentType, method: row.method as PaymentMethod, receivedAt, reference: typeof row.reference === "string" ? row.reference.slice(0, 80) : undefined, sendReceipt: row.sendReceipt === true };
  });
}

/**
 * Records the staged payments on the order just created, in the order they were added, each as a confirmed payment with
 * its receipt. Stops at the first one the order cannot take (more than the balance) and says so; the ones before it stay.
 */
export async function recordStagedPayments(organizationId: string, orderId: string, staged: StagedPayment[], actorUserId?: string) {
  const recorded: { paymentId: string; sendReceipt: boolean }[] = [];
  for (const item of staged) {
    const payment = await recordPayment({
      organizationId,
      orderId,
      amount: item.amount,
      type: item.type,
      method: item.method,
      receivedAt: item.receivedAt ? new Date(item.receivedAt) : undefined,
      reference: item.reference,
      actorUserId,
    });
    recorded.push({ paymentId: payment.id, sendReceipt: item.sendReceipt === true });
  }
  return recorded;
}

/** The kitchen team confirms a UPI payment once it has reached their account. */
export async function confirmPayment(organizationId: string, paymentId: string, actorUserId?: string) {
  const payment = await prisma.payment.findFirstOrThrow({ where: { id: paymentId, organizationId } });
  if (payment.status === "CONFIRMED") {
    await completeConfirmedPayment(organizationId, payment);
    return payment;
  }
  if (payment.status !== "PENDING") throw new PaymentError("Only a payment that is awaiting confirmation can be confirmed.", { key: "payments.errors.notAwaitingConfirm" });
  // Razorpay rows are confirmed by Razorpay alone; a PENDING one is a checkout that may never have been paid.
  if (payment.source !== "UPI_QR") throw new PaymentError("Only a UPI payment the customer reported can be confirmed here.", { key: "payments.errors.notUpiConfirm" });
  // Same order-row lock as recordPayment (#123). Two people clicking Confirm at once: only the one that flips PENDING goes on to the receipt and audit.
  const claimed = await prisma.$transaction(async (tx) => {
    await lockOrder(tx, payment.orderId);
    // Someone else confirmed it while we waited for the lock: their payment is already in the balance, so don't check it again.
    if ((await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, select: { status: true } })).status !== "PENDING") return { count: 0 };
    const { balance } = await orderBalance(organizationId, payment.orderId);
    if (Number(payment.amount) > balance + 0.005) throw new PaymentError("Confirming this would take the order past what it owes.", { key: "payments.errors.confirmOverBalance" });
    return tx.payment.updateMany({ where: { id: paymentId, organizationId, status: "PENDING" }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
  });
  if (claimed.count === 0) {
    await completeConfirmedPayment(organizationId, payment);
    return prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  }
  await completeConfirmedPayment(organizationId, payment);
  await audit({ organizationId, actorUserId, action: "payment.confirm", recordType: "Payment", recordId: paymentId, after: { amount: Number(payment.amount) } });
  return prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
}

export async function rejectPayment(organizationId: string, paymentId: string, actorUserId?: string) {
  const payment = await prisma.payment.findFirstOrThrow({ where: { id: paymentId, organizationId } });
  if (payment.status !== "PENDING") throw new PaymentError("Only a payment that is awaiting confirmation can be rejected.", { key: "payments.errors.notAwaitingReject" });
  if (payment.source !== "UPI_QR") throw new PaymentError("Only a UPI payment the customer reported can be rejected here.", { key: "payments.errors.notUpiReject" });
  const claimed = await prisma.payment.updateMany({ where: { id: paymentId, organizationId, status: "PENDING" }, data: { status: "FAILED" } });
  if (claimed.count === 0) return;
  await audit({ organizationId, actorUserId, action: "payment.reject", recordType: "Payment", recordId: paymentId });
}

const TYPE_LABEL: Record<PaymentType, string> = { ADVANCE: "Advance", PARTIAL: "Partial payment", FINAL: "Final payment" };
const METHOD_LABEL: Record<PaymentMethod, string> = { UPI: "UPI", CARD: "Card", NET_BANKING: "Net Banking", CASH: "Cash", BANK_TRANSFER: "Bank Transfer" };
export { TYPE_LABEL as PAYMENT_TYPE_LABEL, METHOD_LABEL as PAYMENT_METHOD_LABEL };

/**
 * What follows a payment becoming CONFIRMED: the order's totals, then its receipt. Both are safe to repeat, so a retry of a confirm
 * that stopped half-way (a crash after the claim) finishes the job (#122).
 * shortcut: a retry never sends the receipt email, because the customer may already have it; a receipt that was missing is still on the payment page. Upgrade if kitchens report missing receipt emails.
 */
export async function completeConfirmedPayment(organizationId: string, payment: { id: string; orderId: string }) {
  await syncOrderPayments(payment.orderId);
  await issueReceipt(organizationId, payment.id);
}

/** The receipt for one confirmed payment. Made once; calling again returns the same receipt. */
export async function issueReceipt(organizationId: string, paymentId: string) {
  const existing = await prisma.invoice.findUnique({ where: { receiptForPaymentId: paymentId } });
  if (existing) return existing;
  const payment = await prisma.payment.findFirstOrThrow({
    where: { id: paymentId, organizationId, status: "CONFIRMED" },
    include: { order: { include: { customer: true } } },
  });
  const [organization, timeZone, business] = await Promise.all([prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }), getTenantTimeZone(organizationId), orderLocationId(payment.orderId).then((at) => businessOnInvoice(organizationId, at))]);
  const amount = Number(payment.amount);
  // The number and the receipt share one transaction: a second caller that loses the race on receiptForPaymentId rolls back its number too, so no gap.
  return prisma.$transaction(async (tx) => tx.invoice.create({
    data: {
      organizationId,
      orderId: payment.orderId,
      type: "RECEIPT",
      number: await nextInvoiceNumber(organizationId, "RECEIPT", tx),
      status: "PAID",
      issueDate: payment.receivedAt,
      customerName: payment.order.customer.name,
      customerPhone: payment.order.customer.phone,
      customerEmail: payment.order.customer.email,
      businessName: organization.name,
      ...business,
      taxableValue: amount,
      total: amount,
      receiptForPaymentId: paymentId,
      currency: payment.currency,
      // A rounded cash payment (CA, AU) tells the customer what they handed over; any other note stays the team's own.
      notes: [payment.reference ? `Reference: ${payment.reference}` : "", payment.note?.match(/Cash rounded: received [^·]+/)?.[0].trim() ?? ""].filter(Boolean).join("\n") || null,
      items: {
        create: [
          {
            description: `${TYPE_LABEL[payment.type]} for order ${payment.order.orderNumber ?? "your order"}`,
            detail: `${METHOD_LABEL[payment.method]}, ${longDay(payment.receivedAt, timeZone)}`,
            quantity: 1,
            rate: amount,
            amount,
            sortOrder: 0,
          },
        ],
      },
    },
  })).catch(async (error) => {
    if ((error as { code?: string }).code !== "P2002") throw error;
    return prisma.invoice.findUniqueOrThrow({ where: { receiptForPaymentId: paymentId } });
  });
}

export async function listOrderPayments(organizationId: string, orderId: string) {
  return prisma.payment.findMany({
    where: { organizationId, orderId },
    orderBy: { createdAt: "desc" },
    include: { receipt: { select: { id: true, number: true } } },
  });
}
