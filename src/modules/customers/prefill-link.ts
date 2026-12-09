import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The "Send Menu on WhatsApp" link opens the order form with the customer's name, email and phone filled in
 * (Sharath, 2026-12-10). Stateless like the unsubscribe link: the link carries `?c=<customer id>.<last day>.<HMAC>`,
 * never the details themselves, and works for PREFILL_LINK_DAYS days. Anyone holding a live link sees those three
 * details, as with an abandoned order's resume link.
 */
export const PREFILL_LINK_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

// The hard-coded secret is for development only; production refuses to sign without a real one (as security review F14).
const secret = () => {
  const value = process.env.PREFILL_LINK_SECRET ?? process.env.BETTER_AUTH_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("PREFILL_LINK_SECRET (or BETTER_AUTH_SECRET) must be set in production.");
  return "dev-prefill-link-secret";
};

function sign(customerId: string, lastDay: number): string {
  return createHmac("sha256", secret()).update(`menu-prefill:${customerId}:${lastDay}`).digest("base64url").slice(0, 22);
}

/** The kitchen's menu link with a code that fills in this customer's details on the order form. */
export function prefillMenuUrl(menuUrl: string, customerId: string, now = new Date()): string {
  const lastDay = Math.floor(now.getTime() / DAY_MS) + PREFILL_LINK_DAYS;
  const url = new URL(menuUrl);
  url.searchParams.set("c", `${customerId}.${lastDay}.${sign(customerId, lastDay)}`);
  return url.toString();
}

/** The customer id in a valid, unexpired code; null for anything forged, edited, expired or malformed. */
export function customerIdFromPrefillToken(token: string, now = new Date()): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, day, sig] = parts;
  if (!id || !/^\d+$/.test(day)) return null;
  const lastDay = Number(day);
  if (Math.floor(now.getTime() / DAY_MS) > lastDay) return null;
  const given = Buffer.from(sig);
  const wanted = Buffer.from(sign(id, lastDay));
  return given.length === wanted.length && timingSafeEqual(given, wanted) ? id : null;
}
