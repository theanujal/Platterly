import "server-only";
import { assertOrderAtMyLocation, assertPaymentAtMyLocation } from "@/modules/locations/active-location";
import { InvoiceError } from "@/modules/invoices/invoice";
import { sendReceiptForPayment } from "@/modules/invoices/invoice-send";
import { PaymentError, assertCustomerApproved, confirmPayment, recordPayment, rejectPayment } from "./payment";
import { createPaymentLink, sendPaymentLink, type PaymentLinkKind } from "./payment-links";
import type { PaymentMethod, PaymentType } from "@/generated/prisma/enums";

/**
 * The team's payment changes, shared by the web's Server Actions (`invoices/actions.ts`) and the app (`/api/mobile/v1/orders/[id]/payments`,
 * `…/payment-link`, `/payments/[id]/confirm|reject`), so both follow the same rules (mobile plan, decision 2). The caller checks the `payments`
 * permission first; each function checks the location (404, thrown) and answers a refusal as `{ ok: false, error }`.
 */
export type TeamPaymentResult<T = object> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

const METHODS: PaymentMethod[] = ["UPI", "CARD", "NET_BANKING", "CASH", "BANK_TRANSFER"];
const TYPES: PaymentType[] = ["ADVANCE", "PARTIAL", "FINAL"];
const LINK_KINDS: PaymentLinkKind[] = ["ADVANCE", "BALANCE", "CUSTOM"];

async function guarded<T extends object>(task: () => Promise<TeamPaymentResult<T>>): Promise<TeamPaymentResult<T>> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof InvoiceError || error instanceof PaymentError) return { ok: false, error: error.message };
    throw error;
  }
}

export const emailNote = (emailActive: boolean, hasEmail: boolean) =>
  !hasEmail ? "The customer has no email address on file, so nothing was emailed." : emailActive ? "Sent by email." : "Queued, but email is not connected yet, so nothing is delivered until it is.";

export interface RecordPaymentInput {
  orderId: string;
  invoiceId?: string | null;
  amount: number;
  type: string;
  method: string;
  receivedAt: string;
  reference: string;
  sendReceipt: boolean;
}

export async function recordOrderPayment(organizationId: string, userId: string, input: RecordPaymentInput): Promise<TeamPaymentResult> {
  await assertOrderAtMyLocation(organizationId, userId, input.orderId);
  if (!TYPES.includes(input.type as PaymentType) || !METHODS.includes(input.method as PaymentMethod)) return { ok: false, error: "Choose a payment type and method." };
  return guarded(async () => {
    await assertCustomerApproved(organizationId, input.orderId);
    const payment = await recordPayment({
      organizationId,
      orderId: input.orderId,
      invoiceId: input.invoiceId ?? null,
      amount: input.amount,
      type: input.type as PaymentType,
      method: input.method as PaymentMethod,
      receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(),
      reference: input.reference,
      actorUserId: userId,
    });
    let message = "Payment recorded.";
    if (input.sendReceipt) {
      const sent = await sendReceiptForPayment(organizationId, payment.id, userId);
      if (sent) message = `Payment recorded. ${emailNote(sent.emailActive, sent.hasEmail)}`;
    }
    return { ok: true, message };
  });
}

/** Confirms a waiting payment (a customer's UPI claim). Answers the order and invoice it belongs to, for the caller to refresh. */
export async function confirmOrderPayment(organizationId: string, userId: string, paymentId: string, sendReceipt: boolean): Promise<TeamPaymentResult<{ orderId: string; invoiceId: string | null }>> {
  await assertPaymentAtMyLocation(organizationId, userId, paymentId);
  return guarded(async () => {
    const payment = await confirmPayment(organizationId, paymentId, userId);
    let message = "Payment confirmed.";
    if (sendReceipt) {
      const sent = await sendReceiptForPayment(organizationId, paymentId, userId);
      if (sent) message = `Payment confirmed. ${emailNote(sent.emailActive, sent.hasEmail)}`;
    }
    return { ok: true, message, orderId: payment.orderId, invoiceId: payment.invoiceId ?? null };
  });
}

export async function rejectOrderPayment(organizationId: string, userId: string, paymentId: string): Promise<TeamPaymentResult> {
  await assertPaymentAtMyLocation(organizationId, userId, paymentId);
  return guarded(async () => {
    await rejectPayment(organizationId, paymentId, userId);
    return { ok: true };
  });
}

export async function createOrderPaymentLink(
  organizationId: string,
  userId: string,
  input: { orderId: string; invoiceId?: string | null; kind: unknown; amount?: number; send: boolean },
): Promise<TeamPaymentResult<{ url: string; amount: number }>> {
  await assertOrderAtMyLocation(organizationId, userId, input.orderId);
  // The web's dialog only offers these three; the app's body is checked here.
  if (!LINK_KINDS.includes(input.kind as PaymentLinkKind)) return { ok: false, error: "Choose what the link is for." };
  return guarded(async () => {
    await assertCustomerApproved(organizationId, input.orderId);
    const { link, url } = await createPaymentLink({ organizationId, orderId: input.orderId, invoiceId: input.invoiceId ?? null, kind: input.kind as PaymentLinkKind, amount: input.amount, actorUserId: userId });
    let message = "Payment link ready.";
    if (input.send) {
      const sent = await sendPaymentLink({ organizationId, orderId: input.orderId, url, amount: Number(link.amount) });
      message = sent.emailActive ? "Payment link sent." : "Payment link queued. Email is not connected yet, so copy the link to share it now.";
    }
    return { ok: true, message, url, amount: Number(link.amount) };
  });
}
