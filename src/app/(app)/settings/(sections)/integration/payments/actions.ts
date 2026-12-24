"use server";

import { prisma } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { audit } from "@/lib/audit/audit";
import {
  PaymentSettingsError,
  disconnectRazorpay,
  getRazorpayCredentials,
  saveAdvancePercent,
  saveGstSettings,
  setAutoInvoice,
  saveRazorpay,
  saveUpi,
  setMethodEnabled,
  type PaymentMethodKey,
} from "@/modules/payments/payment-settings";
import { saveTaxSettings } from "@/modules/payments/tax-settings";
import { testRazorpayKeys } from "@/modules/payments/razorpay";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

async function guard() {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ settings: ["edit"] }, organizationId);
  return { organizationId, userId: session.user.id };
}

async function run(fn: () => Promise<ActionResult | void>): Promise<ActionResult> {
  try {
    const result = await fn();
    revalidatePath("/settings/integration/payments");
    return result ?? { ok: true };
  } catch (error) {
    if (error instanceof PaymentSettingsError) return { ok: false, error: error.message };
    throw error;
  }
}

export async function saveRazorpayAction(formData: FormData): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  return run(async () => {
    await saveRazorpay(organizationId, {
      keyId: String(formData.get("keyId") ?? ""),
      keySecret: String(formData.get("keySecret") ?? ""),
      webhookSecret: String(formData.get("webhookSecret") ?? ""),
    });
    // Only the fact that it changed is logged, never a key.
    await audit({ organizationId, actorUserId: userId, action: "payments.razorpay_saved", recordType: "TenantSetting", recordId: "payments.razorpay" });
  });
}

export async function testRazorpayAction(): Promise<ActionResult> {
  const { organizationId } = await guard();
  const creds = await getRazorpayCredentials(organizationId);
  if (!creds) return { ok: false, error: "Save your Razorpay keys first." };
  const ok = await testRazorpayKeys(creds).catch(() => false);
  return ok ? { ok: true, message: "Razorpay accepted your keys." } : { ok: false, error: "Razorpay did not accept these keys. Check the Key ID and Key Secret." };
}

export async function disconnectRazorpayAction(): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  return run(async () => {
    await disconnectRazorpay(organizationId);
    await audit({ organizationId, actorUserId: userId, action: "payments.razorpay_disconnected", recordType: "TenantSetting", recordId: "payments.razorpay" });
  });
}

export async function saveUpiAction(formData: FormData): Promise<ActionResult> {
  const { organizationId } = await guard();
  return run(() => saveUpi(organizationId, { upiId: String(formData.get("upiId") ?? ""), payeeName: String(formData.get("payeeName") ?? "") }));
}

export async function saveAdvanceAction(formData: FormData): Promise<ActionResult> {
  const { organizationId } = await guard();
  return run(() => saveAdvancePercent(organizationId, Number(formData.get("advancePercent"))));
}

export async function saveGstAction(formData: FormData): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  return run(async () => {
    await saveGstSettings(organizationId, {
      // The GSTIN is edited in the Business Profile (it is part of the shared billing profile), never here: keep the number as it is.
      number: (await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { gstNumber: true } })).gstNumber ?? "",
      showOnInvoices: formData.get("gstShowOnInvoices") === "true",
      rate: Number(formData.get("gstRate")),
      type: String(formData.get("gstType") ?? ""),
    });
    await audit({ organizationId, actorUserId: userId, action: "payments.gst_saved", recordType: "TenantSetting", recordId: "payments.gst", after: { rate: Number(formData.get("gstRate")), type: String(formData.get("gstType") ?? ""), showOnInvoices: formData.get("gstShowOnInvoices") === "true" } });
  });
}

/** The tax rates of a kitchen outside India: one name, rate and number per row. A row with a blank rate is left out. */
export async function saveTaxAction(formData: FormData): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  const [names, rates, numbers] = ["taxName", "taxRate", "taxNumber"].map((field) => formData.getAll(field).map(String));
  const lines = names.map((name, i) => ({ name, rate: rates[i] ?? "", number: numbers[i] ?? "" })).filter((row) => row.rate.trim()).map((row) => ({ ...row, rate: Number(row.rate) }));
  return run(async () => {
    await saveTaxSettings(organizationId, { number: String(formData.get("number") ?? ""), lines });
    await audit({ organizationId, actorUserId: userId, action: "payments.tax_saved", recordType: "TenantSetting", recordId: "payments.tax", after: { lines } });
  });
}

export async function setAutoInvoiceAction(enabled: boolean): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  return run(async () => {
    await setAutoInvoice(organizationId, enabled);
    await audit({ organizationId, actorUserId: userId, action: "payments.auto_invoice_toggled", recordType: "TenantSetting", recordId: "payments.autoInvoice", after: { enabled } });
  });
}

export async function setMethodEnabledAction(method: PaymentMethodKey, enabled: boolean): Promise<ActionResult> {
  const { organizationId, userId } = await guard();
  if (method !== "razorpay" && method !== "upi") return { ok: false, error: "Unknown payment method." };
  return run(async () => {
    await setMethodEnabled(organizationId, method, enabled);
    await audit({ organizationId, actorUserId: userId, action: "payments.method_toggled", recordType: "TenantSetting", recordId: `payments.${method}`, after: { enabled } });
  });
}
