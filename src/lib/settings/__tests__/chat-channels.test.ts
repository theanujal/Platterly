import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "@/lib/db";
import { getChatChannels, setChatChannels } from "@/lib/settings/chat-channels";

/** W8: each kitchen's chat buttons start from its country's defaults and can be switched one by one. */
const orgIds: string[] = [];

afterEach(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  orgIds.length = 0;
});

async function kitchen(countryCode: string) {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Chat Test Kitchen", slug: `chat-${crypto.randomUUID().slice(0, 8)}`, createdAt: new Date(), countryCode } });
  orgIds.push(org.id);
  return org;
}

describe("chat channels", () => {
  it("nothing saved: the country's defaults and its phone code", async () => {
    const want = { IN: [["WHATSAPP"], "+91"], US: [["SMS", "CALL"], "+1"], GB: [["WHATSAPP", "SMS"], "+44"], CA: [["SMS", "CALL"], "+1"], AU: [["WHATSAPP", "SMS"], "+61"] } as const;
    for (const [code, [channels, phoneCode]] of Object.entries(want)) {
      expect(await getChatChannels((await kitchen(code)).id)).toEqual({ channels, phoneCode });
    }
  });

  it("saves the kitchen's choice, in WhatsApp, text, call order, and drops anything unknown", async () => {
    const org = await kitchen("US");
    await setChatChannels(org.id, ["CALL", "WHATSAPP", "FAX" as never, "CALL"]);
    expect((await getChatChannels(org.id)).channels).toEqual(["WHATSAPP", "CALL"]);
  });

  it("all switched off stays off (not back to the defaults)", async () => {
    const org = await kitchen("IN");
    await setChatChannels(org.id, []);
    expect(await getChatChannels(org.id)).toEqual({ channels: [], phoneCode: "+91" });
  });
});
