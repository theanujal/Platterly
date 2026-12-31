import { describe, it, expect } from "vitest";
import { approvalChatLinks } from "../approval-whatsapp";

const text = (url: string) => decodeURIComponent(new URL(url).searchParams.get("text") ?? "");
const only = (links: { href: string }[]) => (links.length === 1 ? links[0].href : null);

describe("approvalChatLinks (#127, W8)", () => {
  const base = { customerName: "Asha", kitchenName: "Dummy Kitchen", link: "https://x/y" };

  it("opens a chat with the customer's number and the approval message", () => {
    const url = only(approvalChatLinks({ ...base, phone: "9876543210", purpose: "approval" }));
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(text(url!)).toBe("Hi Asha, this is Dummy Kitchen. Here is your menu for approval: https://x/y");
  });

  it("asks for the venue and delivery details once the menu is approved", () => {
    const url = only(approvalChatLinks({ ...base, phone: "+91 98765 43210", purpose: "venue" }));
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(text(url!)).toBe("Hi Asha, this is Dummy Kitchen. Please share the venue and delivery details for your event here: https://x/y");
  });

  it("gives no link without a usable number", () => {
    for (const phone of [null, undefined, "", "12", "+91 12345"]) expect(approvalChatLinks({ ...base, phone, purpose: "approval" })).toEqual([]);
  });

  it("abroad: the kitchen's text channel with the same message, never a call", () => {
    const links = approvalChatLinks({ ...base, phone: "(212) 555-0123", purpose: "approval", chat: { channels: ["SMS", "CALL"], phoneCode: "+1" } });
    expect(links.map((l) => l.channel)).toEqual(["SMS"]);
    expect(links[0].href).toBe(`sms:+12125550123?&body=${encodeURIComponent("Hi Asha, this is Dummy Kitchen. Here is your menu for approval: https://x/y")}`);
  });
});
