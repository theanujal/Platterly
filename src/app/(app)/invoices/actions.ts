"use server";

import { assertInvoiceAtMyLocation, assertOrderAtMyLocation, assertPaymentAtMyLocation } from "@/modules/locations/active-location";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { InvoiceError, cancelInvoice, generateInvoiceFromOrder } from "@/modules/invoices/invoice";
import { sendInvoiceDocument, sendReceiptForPayment } from "@/modules/invoices/invoice-send";
import { PaymentError } from "@/modules/payments/payment";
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

async function guarded<T extends object = object>(task: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await task();
  } catch (error) {
    if (error instanceof InvoiceError || error instanceof PaymentError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function createInvoiceAction(orderId: string, input: { gstType: GstType; gstRate: number; dueDate: string }): Promise<ActionResult<{ invoiceId: string }>> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["create"] }, organizationId);
  await assertOrderAtMyLocation(organizationId, session.user.id, orderId);
  return guarded(async () => {
    const invoice = await generateInvoiceFromOrder(organizationId, orderId, {
      gstType: input.gstType === "IGST" ? "IGST" : "CGST_SGST",
      gstRate: Number.isFinite(input.gstRate) ? input.gstRate : undefined,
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
  return guarded(async () => {
    const sent = await sendInvoiceDocument(organizationId, invoiceId, session.user.id);
    refresh(undefined, invoiceId);
    return { ok: true, message: emailNote(sent.emailActive, sent.hasEmail) };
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
  const result = await recordOrderPayment(organizationId, session.user.id, input);
  if (result.ok) refresh(input.orderId, input.invoiceId ?? undefined);
  return result;
}

export async function confirmPaymentAction(paymentId: string, sendReceipt: boolean): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  const result = await confirmOrderPayment(organizationId, session.user.id, paymentId, sendReceipt);
  if (!result.ok) return result;
  refresh(result.orderId, result.invoiceId ?? undefined);
  return { ok: true, message: result.message };
}

export async function rejectPaymentAction(paymentId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  const result = await rejectOrderPayment(organizationId, session.user.id, paymentId);
  if (result.ok) refresh();
  return result;
}

export async function sendReceiptAction(paymentId: string): Promise<ActionResult> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["manage"] }, organizationId);
  await assertPaymentAtMyLocation(organizationId, session.user.id, paymentId);
  return guarded<object>(async () => {
    const sent = await sendReceiptForPayment(organizationId, paymentId, session.user.id);
    if (!sent) return { ok: false as const, error: "This payment has no receipt yet." };
    return { ok: true as const, message: emailNote(sent.emailActive, sent.hasEmail) };
  });
}

export async function createPaymentLinkAction(input: { orderId: string; invoiceId?: string | null; kind: PaymentLinkKind; amount?: number; send: boolean }): Promise<ActionResult<{ url: string; amount: number }>> {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["create"] }, organizationId);
  return createOrderPaymentLink(organizationId, session.user.id, input);
}
