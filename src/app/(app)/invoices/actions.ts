"use server";

import { assertInvoiceAtMyLocation, assertOrderAtMyLocation, assertPaymentAtMyLocation } from "@/modules/locations/active-location";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { userMessage, type Translate } from "@/lib/errors";
import { cancelInvoice, generateInvoiceFromOrder, setInvoiceTax } from "@/modules/invoices/invoice";
import { sendInvoiceDocument, sendReceiptForPayment } from "@/modules/invoices/invoice-send";
import type { PaymentLinkKind } from "@/modules/payments/payment-links";
import { confirmOrderPayment, createOrderPaymentLink, emailNote, recordOrderPayment, rejectOrderPayment, type RecordPaymentInput } from "@/modules/payments/team-payments";
import type { GstType } from "@/generated/prisma/enums";

export type ActionResult<T = object> = ({ ok: true; message?: string } & T) | { ok: false; error: string };

function refresh(orderId?: string, invoiceId?: string) {
  revalidatePath("/invoices");
  if (invoiceId) revalidatePath(`/invoices/${invoiceId}`);
  if (orderId) revalidatePath(`/orders/${orderId}`);
  revalidatePath("/orders");
  revalidatePath("/dashboard");
}

/** The person's translator over the whole catalog, loosely typed for keys built at run time (as quotations/actions.ts). */
const translator = async () => (await getTranslations()) as unknown as Translate;

/**
 * Runs an action's work with the person's translator. A refusal comes back in their language by its key, anything internal as
 * "Something went wrong." (Languages L2 invoices, Task 6). Next's own 404s and redirects (another location's order) pass through.
 */
async function guarded<T extends object = object>(task: (t: Translate) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  const t = await translator();
  try {
    return await task(t);
  } catch (error) {
    unstable_rethrow(error);
    return { ok: false, error: userMessage(error, t("orders.errors.somethingWrong"), t) };
  }
}

export async function createInvoiceAction(orderId: string, input: { gstType?: GstType; gstRate?: number; chargeTax?: boolean; dueDate: string }): Promise<ActionResult<{ invoiceId: string }>> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["create"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, orderId);
  return guarded(async () => {
    const invoice = await generateInvoiceFromOrder(organizationId, orderId, {
      gstType: input.gstType === undefined ? undefined : input.gstType === "IGST" ? "IGST" : "CGST_SGST",
      gstRate: Number.isFinite(input.gstRate) ? input.gstRate : undefined,
      chargeTax: typeof input.chargeTax === "boolean" ? input.chargeTax : undefined,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
      actorUserId: session.user.id,
    });
    refresh(orderId, invoice.id);
    return { ok: true, invoiceId: invoice.id };
  });
}

export async function sendInvoiceAction(invoiceId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["edit"] }, organizationId);
  await assertInvoiceAtMyLocation(organizationId, session.user.id, invoiceId);
  return guarded(async (t) => {
    const sent = await sendInvoiceDocument(organizationId, invoiceId, session.user.id);
    refresh(undefined, invoiceId);
    return { ok: true, message: emailNote(sent.emailActive, sent.hasEmail, t) };
  });
}

/** "Charge tax" on a draft (W6): changes the invoice and its order together. */
export async function setInvoiceTaxAction(invoiceId: string, chargeTax: boolean): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["edit"] }, organizationId);
  await assertInvoiceAtMyLocation(organizationId, session.user.id, invoiceId);
  return guarded(async () => {
    const { orderId } = await setInvoiceTax(organizationId, invoiceId, chargeTax === true, session.user.id);
    refresh(orderId, invoiceId);
    return { ok: true };
  });
}

export async function cancelInvoiceAction(invoiceId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["delete"] }, organizationId);
  await assertInvoiceAtMyLocation(organizationId, session.user.id, invoiceId);
  return guarded(async () => {
    await cancelInvoice(organizationId, invoiceId, session.user.id);
    refresh(undefined, invoiceId);
    return { ok: true };
  });
}

export type RecordPaymentFormValues = RecordPaymentInput;

export async function recordPaymentAction(input: RecordPaymentFormValues): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["create"] }, organizationId);
  return guarded(async (t) => {
    const result = await recordOrderPayment(organizationId, session.user.id, input, t);
    if (result.ok) refresh(input.orderId, input.invoiceId ?? undefined);
    return result;
  });
}

export async function confirmPaymentAction(paymentId: string, sendReceipt: boolean): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  return guarded(async (t) => {
    const result = await confirmOrderPayment(organizationId, session.user.id, paymentId, sendReceipt, t);
    if (!result.ok) return result;
    refresh(result.orderId, result.invoiceId ?? undefined);
    return { ok: true, message: result.message };
  });
}

export async function rejectPaymentAction(paymentId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  return guarded(async (t) => {
    const result = await rejectOrderPayment(organizationId, session.user.id, paymentId, t);
    if (result.ok) refresh();
    return result;
  });
}

export async function sendReceiptAction(paymentId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  await assertPaymentAtMyLocation(organizationId, session.user.id, paymentId);
  return guarded<object>(async (t) => {
    const sent = await sendReceiptForPayment(organizationId, paymentId, session.user.id);
    if (!sent) return { ok: false as const, error: t("payments.errors.noReceipt") };
    return { ok: true as const, message: emailNote(sent.emailActive, sent.hasEmail, t) };
  });
}

export async function createPaymentLinkAction(input: { orderId: string; invoiceId?: string | null; kind: PaymentLinkKind; amount?: number; send: boolean }): Promise<ActionResult<{ url: string; amount: number }>> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["create"] }, organizationId);
  return guarded((t) => createOrderPaymentLink(organizationId, session.user.id, input, t));
}
