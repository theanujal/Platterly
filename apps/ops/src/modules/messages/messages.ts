import "server-only";
import { usesWhatsApp } from "@platterly/contract";
import { Prisma, type MessageChannel } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { renderCreditNote } from "@/modules/billing/invoice-pdf";
import { getProductBillingEmail } from "@/modules/billing/product-billing-profile";
import { sendEmail } from "./zeptomail";
import { sendWacrmMessage, wacrmConfig } from "./wacrm";
import { TEMPLATES, hasTemplate, renderTemplate, whatsappMessage, type Variables } from "./templates";

/**
 * Messages from Platterly to a business owner (docs/ops-contract.md 9), by email and, for templates with a WhatsApp version,
 * WhatsApp (one row each). Written to `message_log` first, then sent, so a send that fails is retried from the stored
 * template and variables:
 *   sent -> done          not configured / no owner email or phone -> skipped (kept in the log, never retried)
 *   provider error or network error -> retry at 1m, 5m, 30m, 2h, 12h, then failed
 * A claim pushes the next attempt forward before sending, so two workers never send one message together.
 */
export const RETRY_DELAYS_SECONDS = [60, 300, 1800, 7200, 43200];
export const MAX_ATTEMPTS = RETRY_DELAYS_SECONDS.length + 1;
const CLAIM_LOCK_MS = 2 * 60_000;

export type SendOutcome = "sent" | "skipped" | "retry" | "failed" | "busy";

export interface MessageInput {
  businessId: string;
  productKey: string;
  template: string;
  variables?: Variables;
  /** The same fact again (a retried event, a daily sweep) sends once. */
  dedupeKey?: string;
  /** Email only, even when the template has a WhatsApp version (the yearly 30- and 1-day reminders). */
  emailOnly?: boolean;
}

/** Writes the log row and makes the first attempt. Refuses an unknown template or missing variable before anything is stored. */
export async function sendMessage(input: MessageInput, fetchImpl: typeof fetch = fetch): Promise<{ ok: true; id: string | null; outcome: SendOutcome | "duplicate" } | { ok: false; error: string }> {
  if (!hasTemplate(input.template)) return { ok: false, error: `unknown template "${input.template}"` };
  const check = renderTemplate(input.template, input.variables ?? {}, { businessName: "", ownerName: "", productName: "", productUrl: "" });
  if (!check.ok) return { ok: false, error: check.error };

  const email = await logAndAttempt(input, "EMAIL", input.dedupeKey ?? null, fetchImpl);
  // WhatsApp is its own row, sent and retried on its own; a problem with it never touches the email.
  if (!input.emailOnly && TEMPLATES[input.template].whatsapp) await logAndAttempt(input, "WHATSAPP", input.dedupeKey ? `wa:${input.dedupeKey}` : null, fetchImpl);
  return email;
}

async function logAndAttempt(input: MessageInput, channel: MessageChannel, dedupeKey: string | null, fetchImpl: typeof fetch): Promise<{ ok: true; id: string | null; outcome: SendOutcome | "duplicate" }> {
  let id: string;
  try {
    const row = await prisma.messageLog.create({
      data: { businessId: input.businessId, productKey: input.productKey, template: input.template, channel, variables: (input.variables ?? {}) as Prisma.InputJsonValue, dedupeKey },
      select: { id: true },
    });
    id = row.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { ok: true, id: null, outcome: "duplicate" };
    throw error;
  }
  return { ok: true, id, outcome: await attemptMessage(id, new Date(), fetchImpl) };
}

/** Messages about money and the subscription: they go to the business's billing email (Account > Billing Details) when it has one, and to the owner otherwise. */
const BILLING_TEMPLATES = new Set(["payment_received", "payment_failed", "refund_approved", "refund_declined", "plan_changed", "plan_renewal_due", "plan_grace", "plan_locked", "autopay_failed", "autopay_upcoming", "autopay_today", "autopay_stopped", "autopay_paused", "autopay_resumed", "downgrade_approval"]);

export async function attemptMessage(id: string, now: Date = new Date(), fetchImpl: typeof fetch = fetch): Promise<SendOutcome> {
  const claimed = await prisma.messageLog.updateMany({
    where: { id, status: "PENDING", OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
    data: { nextAttemptAt: new Date(now.getTime() + CLAIM_LOCK_MS), attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return "busy";
  const row = await prisma.messageLog.findUniqueOrThrow({ where: { id } });

  const [business, product] = await Promise.all([prisma.business.findUnique({ where: { id: row.businessId } }), row.productKey ? prisma.product.findUnique({ where: { key: row.productKey } }) : null]);
  const finish = async (data: Prisma.MessageLogUpdateInput, outcome: SendOutcome): Promise<SendOutcome> => {
    await prisma.messageLog.update({ where: { id }, data });
    return outcome;
  };
  const origin = (value: string | undefined) => (value ?? "").trim().replace(/\/+$/, "") || undefined;
  const context = { businessName: business?.name ?? "", ownerName: business?.ownerName ?? "", productName: product?.name ?? "Platterly", productUrl: product?.baseUrl ?? "https://platterly.in", productKey: row.productKey ?? undefined, storeUrl: origin(process.env.STORE_ORIGIN), accountUrl: origin(process.env.ACCOUNT_ORIGIN) };
  const retryOrFail = (base: Prisma.MessageLogUpdateInput, reason: string) =>
    row.attempts < MAX_ATTEMPTS ? finish({ ...base, error: reason, nextAttemptAt: new Date(now.getTime() + RETRY_DELAYS_SECONDS[row.attempts - 1] * 1000) }, "retry") : finish({ ...base, status: "FAILED", error: reason, nextAttemptAt: null }, "failed");

  if (row.channel === "WHATSAPP") {
    // WhatsApps go to India, the UK and Australia (W8 Task 5, Sharath 2026-12-31); in the US and Canada the owner gets the email only.
    if (business && !usesWhatsApp(business.countryCode)) return finish({ status: "SKIPPED", error: "WhatsApp messages are not sent to businesses in this country.", nextAttemptAt: null }, "skipped");
    if (!business?.ownerPhone) return finish({ status: "SKIPPED", error: "The business has no WhatsApp number.", nextAttemptAt: null }, "skipped");
    const config = wacrmConfig(process.env, process.env.WACRM_ALLOW_IN_TESTS === "1");
    if (!config) return finish({ status: "SKIPPED", error: "WhatsApp is not set up.", nextAttemptAt: null }, "skipped");
    const wa = whatsappMessage(row.template, row.variables as Variables, context);
    if (!wa) return finish({ status: "FAILED", error: `template "${row.template}" has no WhatsApp version`, nextAttemptAt: null }, "failed");
    const result = await sendWacrmMessage(config, { to: business.ownerPhone, text: wa.text, template: { name: wa.name, params: wa.params } }, fetchImpl);
    const base = { toPhone: result.to, subject: wa.name };
    if (result.status === "sent") return finish({ ...base, status: "SENT", sentAt: new Date(), providerMessage: result.providerMessageId, error: null, nextAttemptAt: null }, "sent");
    return retryOrFail(base, result.reason);
  }

  // A billing message goes to the billing email of the product it is about, else the owner.
  const billingEmail = BILLING_TEMPLATES.has(row.template)
    ? ((row.productKey ? await getProductBillingEmail(row.businessId, row.productKey) : null) ?? null)
    : null;
  const toEmail = billingEmail ?? business?.ownerEmail ?? null;
  if (!toEmail) return finish({ status: "SKIPPED", error: "The business has no owner email.", nextAttemptAt: null }, "skipped");
  const rendered = renderTemplate(row.template, row.variables as Variables, context);
  if (!rendered.ok) return finish({ status: "FAILED", error: rendered.error, nextAttemptAt: null }, "failed");

  // An approved refund's email carries its credit note as a PDF (the same file the Account offers). A missing one never stops the email.
  const refundId = row.template === "refund_approved" ? (row.variables as Variables).refundId : undefined;
  const note = typeof refundId === "string" ? await renderCreditNote(refundId).catch(() => null) : null;
  const attachments = note ? [{ name: note.fileName, bytes: note.bytes, mimeType: "application/pdf" }] : undefined;
  const result = await sendEmail({ to: toEmail, subject: rendered.value.subject, html: rendered.value.html, attachments }, fetchImpl);
  const base = { toEmail, subject: rendered.value.subject };
  if (result.status === "sent") return finish({ ...base, status: "SENT", sentAt: new Date(), providerMessage: result.providerMessageId, error: null, nextAttemptAt: null }, "sent");
  if (result.status === "skipped") return finish({ ...base, status: "SKIPPED", error: result.reason, nextAttemptAt: null }, "skipped");
  return retryOrFail(base, result.reason);
}

/** The scheduled part: sends what is due (first attempts that were interrupted, and retries). Returns how many went out. */
export async function runDueMessages(now: Date = new Date(), limit = 50): Promise<number> {
  const due = await prisma.messageLog.findMany({ where: { status: "PENDING", OR: [{ nextAttemptAt: null, createdAt: { lte: new Date(now.getTime() - CLAIM_LOCK_MS) } }, { nextAttemptAt: { lte: now } }] }, orderBy: { createdAt: "asc" }, take: limit, select: { id: true } });
  let sent = 0;
  for (const { id } of due) if ((await attemptMessage(id, now)) === "sent") sent += 1;
  return sent;
}

/**
 * Ops's own messages (receipts, failed payments, trial notices). A problem sending one is logged and never reaches the code
 * that moved the money or locked the trial: those facts are already true.
 */
export async function tellOwner(input: MessageInput): Promise<void> {
  try {
    const result = await sendMessage(input);
    if (!result.ok) console.error("[ops messages] not sent:", input.template, result.error);
  } catch (error) {
    console.error("[ops messages] could not send", input.template, error);
  }
}
