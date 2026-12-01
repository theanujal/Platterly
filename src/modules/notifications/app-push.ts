import "server-only";
import { prisma } from "@/lib/db";
import type { PushMessage, PushResult } from "./push";

const EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send";

/** What an Expo push token looks like; anything else is refused, so a hand-made request can't make Caterly post to another address. */
export const EXPO_PUSH_TOKEN = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{1,200}\]$/;

/**
 * The Caterly app's push (mobile plan, decision 3): the same title, message and link as the web push, sent through Expo's push service to the phones
 * where this person has the app signed in to THIS kitchen. It respects `User.pushEnabled` like the web push, and forgets a phone Expo says is gone.
 * Never throws: the caller is `notify`, which runs inside business actions.
 * shortcut: only the send tickets are read; Expo's later delivery receipts (`/push/getReceipts`) are not checked. Add that before go-live if phones
 * that uninstalled the app pile up.
 */
export async function sendAppPush(userId: string, organizationId: string, message: PushMessage, fetchFn: typeof fetch = fetch): Promise<PushResult> {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { pushEnabled: true, mobilePushTokens: { where: { organizationId }, select: { id: true, token: true } } } });
    if (!user || user.mobilePushTokens.length === 0) return { status: "skipped", reason: "No phone has the app signed in." };
    if (!user.pushEnabled) return { status: "skipped", reason: "The person switched push off." };
    const phones = user.mobilePushTokens;
    const response = await fetchFn(EXPO_PUSH_URL, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(phones.map((p) => ({ to: p.token, title: message.title, body: message.body, data: { url: message.url ?? "/dashboard" }, sound: "default" }))),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await response.json().catch(() => null)) as { data?: { status?: string; details?: { error?: string } }[] } | null;
    if (!response.ok || !Array.isArray(json?.data)) return { status: "failed", reason: `Expo push answered HTTP ${response.status}.` };
    const tickets = json.data;
    const sent = phones.filter((_, i) => tickets[i]?.status === "ok").map((p) => p.id);
    const gone = phones.filter((_, i) => tickets[i]?.details?.error === "DeviceNotRegistered").map((p) => p.id);
    if (gone.length > 0) await prisma.mobilePushToken.deleteMany({ where: { id: { in: gone } } });
    if (sent.length > 0) await prisma.mobilePushToken.updateMany({ where: { id: { in: sent } }, data: { lastUsedAt: new Date() } });
    return sent.length > 0 ? { status: "sent", devices: sent.length } : { status: "failed", reason: "No phone accepted the message." };
  } catch (error) {
    return { status: "failed", reason: error instanceof Error ? error.message : "Push failed." };
  }
}
