import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { CUSTOMERS_NAMESPACES } from "../customers-namespaces";
import { CustomerCard, CustomerListCells, buildMenuMessageHref, type CustomerDisplayData } from "../_components/customer-display";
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
    expect(render(h(CustomerCard, { customer: asha, menuHref: HREF, editAction: null }))).toMatchSnapshot();
    expect(render(h(CustomerCard, { customer: ravi, menuHref: null, editAction: null }))).toMatchSnapshot();
    expect(table(h(CustomerListCells, { customer: asha, menuHref: HREF, editAction: null }))).toMatchSnapshot();
    expect(table(h(CustomerListCells, { customer: ravi, menuHref: null, editAction: null }))).toMatchSnapshot();
  });

  it("word the labels in the person's language and leave typed data as typed", () => {
    const html = render(h(CustomerCard, { customer: asha, menuHref: HREF, editAction: null }), HI, "hi");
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
  it("stays English: it goes to the customer", () => {
    expect(buildMenuMessageHref({ name: "Asha Menon", phone: "+919800000101" }, "FRAGEN", "https://catering.platterly.in/fragen?c=1")).toBe(
      `https://wa.me/919800000101?text=${encodeURIComponent("Hi Asha Menon, this is FRAGEN. Here's our menu — pick your dishes and plan your event: https://catering.platterly.in/fragen?c=1")}`,
    );
  });
});
