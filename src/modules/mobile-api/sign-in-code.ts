import "server-only";
import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/notifications/email/zeptomail";
import { appSignInCodeEmail } from "@/lib/notifications/email/templates";
import { sendWacrmMessage, wacrmConfig } from "@/lib/notifications/whatsapp/wacrm";
import { isRateLimited } from "@/lib/rate-limit";

const TTL_MINUTES = 10;
const RESEND_AFTER_MS = 60_000;
const MAX_ATTEMPTS = 5;
/** New codes per email a day: the per-address limits do not stop someone who changes address each minute (5 guesses per code). */
const CODES_PER_DAY = 10;
/** Meta "authentication" template; WhatsApp is used only once it is approved and listed in WACRM_TEMPLATES_APPROVED (free text is dropped outside 24 h). */
export const SIGN_IN_TEMPLATE = "caterly_sign_in_code";

type Stored = { userId: string; codeHash: string; attempts: number };

const normalise = (email: string) => email.trim().toLowerCase();
const identifierFor = (email: string) => `mobile-sign-in:${createHash("sha256").update(email).digest("base64url")}`;
const hashCode = (userId: string, code: string) => createHmac("sha256", process.env.BETTER_AUTH_SECRET ?? "").update(`${userId}:${code}`).digest("base64url");

/**
 * App sign-in, step 1 (mobile plan decision 1, revised 2026-11-30: a code by email and WhatsApp, no browser). Sends a 6-digit code to a person who is
 * active in at least one kitchen; for anyone else it does nothing, and the caller answers the same either way, so the app never reveals who has an
 * account. A second request within a minute sends nothing new (the code already sent stays valid).
 * Limits: per email (resend cooldown, 5 tries, 10 new codes a day) here; per visitor address in the two routes and in Nginx (`/api/mobile/v1/auth/`).
 */
export async function requestSignInCode(rawEmail: string, now = new Date()): Promise<void> {
  const email = normalise(rawEmail);
  if (!email.includes("@") || email.length > 254) return;
  const user = await prisma.user.findFirst({ where: { email }, select: { id: true, email: true, phone: true } });
  if (!user || (await prisma.member.count({ where: { userId: user.id, disabledAt: null } })) === 0) return;

  const identifier = identifierFor(email);
  const existing = await prisma.verification.findFirst({ where: { identifier }, orderBy: { createdAt: "desc" } });
  if (existing && existing.expiresAt > now && now.getTime() - existing.createdAt.getTime() < RESEND_AFTER_MS) return;
  // shortcut: in-memory, so a restart resets it and it holds for one app process only (as today); move to the DB or Redis if catering runs more than one.
  if (isRateLimited(`mobile-code:${email}`, CODES_PER_DAY, 86_400_000, now.getTime())) return;
  await prisma.verification.deleteMany({ where: { identifier } });

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const stored: Stored = { userId: user.id, codeHash: hashCode(user.id, code), attempts: 0 };
  await prisma.verification.create({
    data: { id: crypto.randomUUID(), identifier, value: JSON.stringify(stored), createdAt: now, expiresAt: new Date(now.getTime() + TTL_MINUTES * 60_000) },
  });

  const mail = appSignInCodeEmail(code, TTL_MINUTES);
  const emailResult = await sendEmail({ to: user.email, subject: mail.subject, html: mail.html });
  if (emailResult.status === "failed") console.error("[mobile sign-in] code email failed:", emailResult.reason);
  const whatsapp = wacrmConfig();
  if (whatsapp?.approvedTemplates.includes(SIGN_IN_TEMPLATE) && user.phone) {
    const result = await sendWacrmMessage(whatsapp, {
      to: user.phone,
      text: `${code} is your Caterly app sign-in code. It is valid for ${TTL_MINUTES} minutes. Do not share it with anyone.`,
      template: { name: SIGN_IN_TEMPLATE, params: [code] },
    });
    if (result.status === "failed") console.error("[mobile sign-in] code WhatsApp failed:", result.reason);
  }
}

/** App sign-in, step 2: the person and the kitchen to sign in to, or null (no code, expired, wrong, used up, or no longer active anywhere). */
export async function verifySignInCode(rawEmail: string, code: string): Promise<{ userId: string; organizationId: string } | null> {
  if (!/^\d{6}$/.test(code)) return null;
  const row = await prisma.verification.findFirst({ where: { identifier: identifierFor(normalise(rawEmail)) }, orderBy: { createdAt: "desc" } });
  if (!row) return null;
  if (row.expiresAt.getTime() < Date.now()) {
    await prisma.verification.deleteMany({ where: { id: row.id } });
    return null;
  }
  const stored = JSON.parse(row.value) as Stored;
  // Count the try BEFORE checking it, in one atomic statement: guesses sent at the same moment each get their own number, so only 5 are ever checked.
  const counted = await prisma.$queryRaw<{ value: string }[]>`
    UPDATE verification SET value = jsonb_set(value::jsonb, '{attempts}', to_jsonb((value::jsonb->>'attempts')::int + 1))::text
    WHERE id = ${row.id} RETURNING value`;
  if (counted.length !== 1) return null;
  const attempt = (JSON.parse(counted[0]!.value) as Stored).attempts;
  if (attempt > MAX_ATTEMPTS) return null;
  const expected = Buffer.from(stored.codeHash);
  const actual = Buffer.from(hashCode(stored.userId, code));
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    if (attempt >= MAX_ATTEMPTS) await prisma.verification.deleteMany({ where: { id: row.id } });
    return null;
  }
  // Of two requests racing with the right code, only the one whose delete removed the row signs in.
  if ((await prisma.verification.deleteMany({ where: { id: row.id } })).count !== 1) return null;
  const member = await prisma.member.findFirst({ where: { userId: stored.userId, disabledAt: null }, orderBy: { createdAt: "asc" }, select: { organizationId: true } });
  return member ? { userId: stored.userId, organizationId: member.organizationId } : null;
}
