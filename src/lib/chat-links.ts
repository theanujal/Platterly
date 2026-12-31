import type { ChatChannel } from "@platterly/contract/country";
import { isValidPhone, normalizePhone } from "./phone";

/**
 * The chat buttons' links (W8): WhatsApp (wa.me), text message (sms:, opens the phone's Messages app) and call (tel:).
 * Pure, so server pages and client components share it. A number without its code is read in the kitchen's country.
 */
export type ChatLink = { channel: ChatChannel; href: string };

/** The order the buttons always show in. */
export const CHAT_CHANNELS: readonly ChatChannel[] = ["WHATSAPP", "SMS", "CALL"];

export function chatLinks(input: { phone: string | null | undefined; phoneCode: string; channels: readonly ChatChannel[]; message?: string }): ChatLink[] {
  if (!input.phone) return [];
  const e164 = normalizePhone(input.phone, input.phoneCode);
  if (!e164.startsWith("+") || !isValidPhone(e164)) return [];
  const text = input.message ? encodeURIComponent(input.message) : "";
  const href: Record<ChatChannel, string> = {
    WHATSAPP: `https://wa.me/${e164.slice(1)}${text ? `?text=${text}` : ""}`,
    // "?&body=" is the one form both iOS and Android Messages read.
    SMS: `sms:${e164}${text ? `?&body=${text}` : ""}`,
    CALL: `tel:${e164}`,
  };
  return CHAT_CHANNELS.filter((channel) => input.channels.includes(channel)).map((channel) => ({ channel, href: href[channel] }));
}

/** A kitchen's switched-on channels and its calling code, as getChatChannels() gives them. */
export type ChatSetup = { channels: readonly ChatChannel[]; phoneCode: string };

/** India before W8: WhatsApp only. For a caller that was given no setup (an older caller or a test). */
export const INDIA_CHAT: ChatSetup = { channels: ["WHATSAPP"], phoneCode: "+91" };

/** The links that carry a message (WhatsApp, text): a call cannot, so "send the menu / link / order" places leave it out. */
export const messageLinks = (phone: string | null | undefined, chat: ChatSetup, message?: string): ChatLink[] =>
  chatLinks({ phone, phoneCode: chat.phoneCode, channels: chat.channels.filter((channel) => channel !== "CALL"), message });
