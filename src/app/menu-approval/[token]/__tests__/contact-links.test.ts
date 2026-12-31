import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ContactLinks } from "../_components/contact-links";

/** W8: the customer's "contact the kitchen" card. Call always; then the kitchen's chat buttons. */
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));

describe("ContactLinks", () => {
  it("India as before: Call, WhatsApp with the message, Email", () => {
    const html = renderToStaticMarkup(h(ContactLinks, { contact: { phone: "+919000000001", email: "k@example.test" }, message: "Hello" }));
    expect(hrefs(html)).toEqual(["tel:+919000000001", "https://wa.me/919000000001?text=Hello", "mailto:k@example.test"]);
    expect(html).toContain("WhatsApp");
    expect(html).not.toContain("Text<");
  });

  it("a US kitchen with text and call on: Call, Text with the message, no WhatsApp", () => {
    const html = renderToStaticMarkup(h(ContactLinks, { contact: { phone: "+15125550123", email: null }, message: "Hello there", chat: { channels: ["SMS", "CALL"], phoneCode: "+1" } }));
    expect(hrefs(html)).toEqual(["tel:+15125550123", "sms:+15125550123?&body=Hello%20there"]);
  });

  it("every chat button off: Call stays", () => {
    const html = renderToStaticMarkup(h(ContactLinks, { contact: { phone: "+447400123456", email: null }, chat: { channels: [], phoneCode: "+44" } }));
    expect(hrefs(html)).toEqual(["tel:+447400123456"]);
  });
});
