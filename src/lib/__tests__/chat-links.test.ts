import { describe, it, expect } from "vitest";
import { chatLinks } from "../chat-links";
import { whatsappDigits } from "../phone";

/** W8: the chat buttons' links (wa.me, sms:, tel:) from a phone number, the kitchen's channels and a message. */
describe("chatLinks", () => {
  it("India's WhatsApp link is today's link, byte for byte", () => {
    expect(chatLinks({ phone: "+919876543210", phoneCode: "+91", channels: ["WHATSAPP"], message: "Hi" })).toEqual([{ channel: "WHATSAPP", href: "https://wa.me/919876543210?text=Hi" }]);
    // A bare 10-digit legacy number in India, as whatsappDigits read it before W8.
    expect(chatLinks({ phone: "9876543210", phoneCode: "+91", channels: ["WHATSAPP"] })).toEqual([{ channel: "WHATSAPP", href: "https://wa.me/919876543210" }]);
  });

  it("text and call for a US number typed without its code, with the message escaped", () => {
    expect(chatLinks({ phone: "(212) 555-0123", phoneCode: "+1", channels: ["SMS", "CALL"], message: "Hi & bye" })).toEqual([
      { channel: "SMS", href: "sms:+12125550123?&body=Hi%20%26%20bye" },
      { channel: "CALL", href: "tel:+12125550123" },
    ]);
  });

  it("never reads a bare 10-digit number abroad as Indian", () => {
    const links = chatLinks({ phone: "2125550123", phoneCode: "+1", channels: ["WHATSAPP", "SMS", "CALL"] });
    expect(links.map((l) => l.href)).toEqual(["https://wa.me/12125550123", "sms:+12125550123", "tel:+12125550123"]);
    expect(links.some((l) => l.href.includes("91"))).toBe(false);
  });

  it("keeps the order WhatsApp, text, call whatever order the channels come in", () => {
    expect(chatLinks({ phone: "+447400123456", phoneCode: "+44", channels: ["CALL", "SMS", "WHATSAPP"] }).map((l) => l.channel)).toEqual(["WHATSAPP", "SMS", "CALL"]);
  });

  it("gives nothing with no channels, no phone or an invalid phone", () => {
    expect(chatLinks({ phone: "+12125550123", phoneCode: "+1", channels: [] })).toEqual([]);
    expect(chatLinks({ phone: null, phoneCode: "+1", channels: ["SMS"] })).toEqual([]);
    expect(chatLinks({ phone: "12345", phoneCode: "+1", channels: ["SMS"] })).toEqual([]);
  });
});

describe("whatsappDigits with the kitchen's code", () => {
  it("India unchanged; abroad a national number takes the kitchen's code", () => {
    expect(whatsappDigits("9876543210")).toBe("919876543210");
    expect(whatsappDigits("07400 123456", "+44")).toBe("447400123456");
  });
});
