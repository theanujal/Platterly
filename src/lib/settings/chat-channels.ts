import "server-only";
import { countryOf, type ChatChannel } from "@platterly/contract/country";
import { prisma } from "@/lib/db";
import { CHAT_CHANNELS } from "@/lib/chat-links";
import { getSetting, setSetting } from "./settings";

/** Which chat buttons a kitchen shows (W8, Settings > Chat buttons). Nothing saved = its country's defaults. */
const KEY = "chat.channels";

const known = (list: readonly unknown[]): ChatChannel[] => CHAT_CHANNELS.filter((channel) => list.includes(channel));

export async function getChatChannels(organizationId: string): Promise<{ channels: ChatChannel[]; phoneCode: string }> {
  const [org, stored] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true } }),
    getSetting<unknown>(organizationId, KEY),
  ]);
  const country = countryOf(org.countryCode);
  return { channels: Array.isArray(stored) ? known(stored) : [...country.chatDefaults], phoneCode: country.phoneCode };
}

/** Saves the switched-on channels; an empty list means every chat button off. */
export async function setChatChannels(organizationId: string, channels: readonly ChatChannel[]): Promise<void> {
  await setSetting(organizationId, KEY, known(channels));
}
