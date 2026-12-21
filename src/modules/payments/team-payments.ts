import "server-only";
import { assertOrderAtMyLocation, assertPaymentAtMyLocation } from "@/modules/locations/active-location";
import { InvoiceError } from "@/modules/invoices/invoice";
import { sendReceiptForPayment } from "@/modules/invoices/invoice-send";
import { PaymentError, assertCustomerApproved, confirmPayment, recordPayment, rejectPayment } from "./payment";
import { createPaymentLink, sendPaymentLink, type PaymentLinkKind } from "./payment-links";
import { userMessage, type Translate } from "@/lib/errors";
import type { PaymentMethod, PaymentType } from "@/generated/prisma/enums";

/**
 * The team's payment changes, shared by the web's Server Actions (`invoices/actions.ts`) and the app (`/api/mobile/v1/orders/[id]/payments`,
 * `…/payment-link`, `/payments/[id]/confirm|reject`), so both follow the same rules (mobile plan, decision 2). The caller checks the `payments`
 * permission first; each function checks the location (404, thrown) and answers a refusal as `{ ok: false, error }`.
 * Languages L2 (invoices, Task 6): the web passes its translator last, for its notices and refusals in the person's language; the app passes none and gets today's English.
 */
export type TeamPaymentResult<T = object> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

const METHODS: PaymentMethod[] = ["UPI", "CARD", "NET_BANKING", "CASH", "BANK_TRANSFER"];
const TYPES: PaymentType[] = ["ADVANCE", "PARTIAL", "FINAL"];
const LINK_KINDS: PaymentLinkKind[] = ["ADVANCE", "BALANCE", "CUSTOM"];

const say = (translate: Translate | undefined, key: string, english: string, params?: Record<string, string>) => (translate ? translate(key, params) : english);
/** "Payment recorded." + the email note, as one catalog sentence. */
const withNote = (translate: Translate | undefined, message: string, note: string) => say(translate, "payments.notice.withNote", `${message} ${note}`, { message, note });

async function guarded<T extends object>(task: () => Promise<TeamPaymentResult<T>>, translate?: Translate): Promise<TeamPaymentResult<T>> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof InvoiceError || error instanceof PaymentError) return { ok: false, error: userMessage(error, undefined, translate) };
    throw error;
  }
}

export const emailNote = (emailActive: boolean, hasEmail: boolean, translate?: Translate) =>
  !hasEmail
    ? say(translate, "payments.notice.emailNone", "The customer has no email address on file, so nothing was emailed.")
    : emailActive
      ? say(translate, "payments.notice.emailSent", "Sent by email.")
      : say(translate, "payments.notice.emailQueued", "Queued, but email is not connected yet, so nothing is delivered until it is.");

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

export async function recordOrderPayment(organizationId: string, userId: string, input: RecordPaymentInput, translate?: Translate): Promise<TeamPaymentResult> {
  await assertOrderAtMyLocation(organizationId, userId, input.orderId);
  if (!TYPES.includes(input.type as PaymentType) || !METHODS.includes(input.method as PaymentMethod)) return { ok: false, error: say(translate, "payments.errors.typeMethod", "Choose a payment type and method.") };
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
    let message = say(translate, "payments.notice.recorded", "Payment recorded.");
    if (input.sendReceipt) {
      const sent = await sendReceiptForPayment(organizationId, payment.id, userId);
      if (sent) message = withNote(translate, message, emailNote(sent.emailActive, sent.hasEmail, translate));
    }
    return { ok: true, message };
  }, translate);
}

/** Confirms a waiting payment (a customer's UPI claim). Answers the order and invoice it belongs to, for the caller to refresh. */
export async function confirmOrderPayment(organizationId: string, userId: string, paymentId: string, sendReceipt: boolean, translate?: Translate): Promise<TeamPaymentResult<{ orderId: string; invoiceId: string | null }>> {
  await assertPaymentAtMyLocation(organizationId, userId, paymentId);
  return guarded(async () => {
    const payment = await confirmPayment(organizationId, paymentId, userId);
    let message = say(translate, "payments.notice.confirmed", "Payment confirmed.");
    if (sendReceipt) {
      const sent = await sendReceiptForPayment(organizationId, paymentId, userId);
      if (sent) message = withNote(translate, message, emailNote(sent.emailActive, sent.hasEmail, translate));
    }
    return { ok: true, message, orderId: payment.orderId, invoiceId: payment.invoiceId ?? null };
  }, translate);
}

export async function rejectOrderPayment(organizationId: string, userId: string, paymentId: string, translate?: Translate): Promise<TeamPaymentResult> {
  await assertPaymentAtMyLocation(organizationId, userId, paymentId);
  return guarded(async () => {
    await rejectPayment(organizationId, paymentId, userId);
    return { ok: true };
  }, translate);
}

export async function createOrderPaymentLink(
  organizationId: string,
  userId: string,
  input: { orderId: string; invoiceId?: string | null; kind: unknown; amount?: number; send: boolean },
  translate?: Translate,
): Promise<TeamPaymentResult<{ url: string; amount: number }>> {
  await assertOrderAtMyLocation(organizationId, userId, input.orderId);
  // The web's dialog only offers these three; the app's body is checked here.
  if (!LINK_KINDS.includes(input.kind as PaymentLinkKind)) return { ok: false, error: say(translate, "payments.errors.linkKind", "Choose what the link is for.") };
  return guarded(async () => {
    await assertCustomerApproved(organizationId, input.orderId);
    const { link, url } = await createPaymentLink({ organizationId, orderId: input.orderId, invoiceId: input.invoiceId ?? null, kind: input.kind as PaymentLinkKind, amount: input.amount, actorUserId: userId });
    let message = say(translate, "payments.notice.linkReadyFallback", "Payment link ready.");
    if (input.send) {
      const sent = await sendPaymentLink({ organizationId, orderId: input.orderId, url, amount: Number(link.amount) });
      message = sent.emailActive
        ? say(translate, "payments.notice.linkSent", "Payment link sent.")
        : say(translate, "payments.notice.linkQueued", "Payment link queued. Email is not connected yet, so copy the link to share it now.");
    }
    return { ok: true, message, url, amount: Number(link.amount) };
  }, translate);
}
