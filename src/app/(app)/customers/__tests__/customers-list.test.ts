import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { CUSTOMERS_NAMESPACES } from "../customers-namespaces";
import { CustomerCard, CustomerListCells, buildMenuMessageLinks, type CustomerDisplayData } from "../_components/customer-display";
import { CustomerForm } from "../_components/customer-form";
import { formatCustomerDay, formatCustomerWhen } from "../customer-format";

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, CUSTOMERS_NAMESPACES) as Messages;
// Fixed Hindi words for the pieces under test, laid over English, so the test doesn't depend on the drafts' wording.
const HI: Messages = {
  ...EN,
  customers: { ...(EN.customers as object), card: { ...((EN.customers as Messages)?.card ?? {}), totalOrders: "कुल ऑर्डर" } },
  leadSource: { ...(EN.leadSource as object), SOCIAL_MEDIA: "सोशल मीडिया" },
};

const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const table = (el: ReactElement, messages?: Messages, locale?: Locale) => render(h("table", null, h("tbody", null, h("tr", null, el))), messages, locale);

const asha: CustomerDisplayData = { id: "c1", name: "Asha Menon", phone: "+919800000101", email: "asha.menon@example.com", status: "CUSTOMER", isActive: false, orderCount: 3, lastOrderAt: new Date("2026-11-12T10:50:00Z") };
const ravi: CustomerDisplayData = { id: "c2", name: "Ravi Kumar", phone: "+919800000102", email: null, status: "LEAD", isActive: true, orderCount: 0, lastOrderAt: null };
const HREF = "https://wa.me/919800000101?text=hi";
// India's send-menu button, as one WhatsApp link (W8): the snapshots below are today's markup, unchanged.
const LINKS = [{ channel: "WHATSAPP" as const, href: HREF }];

describe("customer dates (customer-format.ts)", () => {
  const d = new Date("2026-03-05T10:00:00Z");
  it("keeps today's English day (en-GB) and writes the time in lower case like every other page (en-IN, W3 decision 4)", () => {
    expect(formatCustomerDay(d, "en")).toBe(d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }));
    expect(formatCustomerDay(d, "en")).toMatch(/^0?5 Mar 2026$/);
    const day = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
    const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
    expect(formatCustomerWhen(d, "en")).toBe(`${day}, ${time}`);
    expect(formatCustomerWhen(d, "en")).toBe("5 Mar 2026, 3:30 pm");
    expect(formatCustomerDay(null, "en")).toBe("—");
  });

  it("uses the Indian variant of the person's language for the others", () => {
    expect(formatCustomerDay(d, "hi")).toBe(d.toLocaleDateString("hi-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }));
    expect(formatCustomerDay(d, "hi")).not.toContain("Mar");
    expect(formatCustomerWhen(d, "ta")).toContain(d.toLocaleTimeString("ta-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }));
    expect(formatCustomerDay(null, "ml")).toBe("—");
  });
});

describe("customer card and list row", () => {
  it("render today's English word for word", () => {
    expect(render(h(CustomerCard, { customer: asha, menuLinks: LINKS, editAction: null }))).toMatchSnapshot();
    expect(render(h(CustomerCard, { customer: ravi, menuLinks: null, editAction: null }))).toMatchSnapshot();
    expect(table(h(CustomerListCells, { customer: asha, menuLinks: LINKS, editAction: null }))).toMatchSnapshot();
    expect(table(h(CustomerListCells, { customer: ravi, menuLinks: null, editAction: null }))).toMatchSnapshot();
  });

  it("a kitchen with text messages on gets a text button with the same message (W8)", () => {
    const sms = [{ channel: "SMS" as const, href: "sms:+12125550123?&body=hi" }];
    const card = render(h(CustomerCard, { customer: asha, menuLinks: sms, editAction: null }));
    expect(card).toContain('href="sms:+12125550123?&amp;body=hi"');
    expect(card).toContain("Send Menu by Text");
    expect(card).not.toContain("wa.me");
    const row = table(h(CustomerListCells, { customer: asha, menuLinks: [], editAction: null }));
    expect(row).not.toContain("wa.me");
    expect(row).not.toContain("sms:");
  });

  it("word the labels in the person's language and leave typed data as typed", () => {
    const html = render(h(CustomerCard, { customer: asha, menuLinks: LINKS, editAction: null }), HI, "hi");
    expect(html).toContain("कुल ऑर्डर");
    expect(html).not.toContain("Total Orders");
    expect(html).toContain("Asha Menon");
    expect(html).toContain("asha.menon@example.com");
    expect(html).toContain(asha.lastOrderAt!.toLocaleDateString("hi-IN", { day: "2-digit", month: "short", year: "numeric" }));
  });
});

describe("customer form", () => {
  const values = { name: "Asha Menon", phone: "+919800000101", email: "", notes: "", isActive: true, isEnquiry: true, leadSource: "SOCIAL_MEDIA" };
  const form = (submitLabel: string) => h(CustomerForm, { initialValues: values, onSubmit: async () => ({ ok: true as const }), onSuccess: () => {}, onCancel: () => {}, submitLabel });

  it("renders today's English word for word", () => {
    expect(render(form("Create customer"))).toMatchSnapshot();
  });

  it("names the chosen lead source from leadSource in the person's language", () => {
    const html = render(form("x"), HI, "hi");
    expect(html).toContain("सोशल मीडिया");
    expect(html).not.toContain("Social Media");
  });
});

describe("the WhatsApp menu message", () => {
  const text = "Hi Asha Menon, this is FRAGEN. Here's our menu — pick your dishes and plan your event: https://catering.platterly.in/fragen?c=1";
  it("stays English: it goes to the customer", () => {
    expect(buildMenuMessageLinks({ name: "Asha Menon", phone: "+919800000101" }, "FRAGEN", "https://catering.platterly.in/fragen?c=1")).toEqual([
      { channel: "WHATSAPP", href: `https://wa.me/919800000101?text=${encodeURIComponent(text)}` },
    ]);
  });
  it("abroad: the kitchen's channels, never a call, and null until the link is claimed (W8)", () => {
    const us = { channels: ["SMS", "CALL"] as const, phoneCode: "+1" };
    expect(buildMenuMessageLinks({ name: "Asha Menon", phone: "+12125550123" }, "FRAGEN", "https://catering.platterly.in/fragen?c=1", us)).toEqual([
      { channel: "SMS", href: `sms:+12125550123?&body=${encodeURIComponent(text)}` },
    ]);
    expect(buildMenuMessageLinks({ name: "Asha Menon", phone: "+12125550123" }, "FRAGEN", null, us)).toBeNull();
  });
});
