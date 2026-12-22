import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { QUOTATIONS_NAMESPACES } from "../quotations-namespaces";
import { formatQuotationDay } from "../quotation-format";

let status: string | null = null;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {} }),
  usePathname: () => "/quotations",
  useSearchParams: () => new URLSearchParams(status ? `status=${status}` : ""),
}));
const { QuotationsFilterBar } = await import("../_components/quotations-filter-bar");

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, QUOTATIONS_NAMESPACES) as Messages;
const orders = EN.orders as Messages;
// Fixed Hindi words for the pieces under test, laid over English, so the test doesn't depend on the drafts' wording.
const HI: Messages = {
  ...EN,
  quotationStatus: { ...(EN.quotationStatus as object), SENT: "भेजा गया" },
  orders: { ...orders, list: { ...orders.list, filters: { ...(orders.list as Messages).filters, allStatus: "सभी स्थिति" } } },
  quotations: { ...(EN.quotations as object), filter: { ...((EN.quotations as Messages).filter ?? {}), aria: "कोटेशन स्थिति फ़िल्टर" } },
};

const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");

describe("quotation dates (quotation-format.ts)", () => {
  it("keeps today's English en-IN format exactly", () => {
    const d = new Date("2026-12-08T00:00:00Z");
    expect(formatQuotationDay(d, "en")).toBe(d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
    expect(formatQuotationDay(d, "en")).toBe("8 Dec 2026");
  });

  it("reads a YYYY-MM-DD string as that calendar day, with the caller's options", () => {
    expect(formatQuotationDay("2026-12-08", "en")).toBe("8 Dec 2026");
    expect(formatQuotationDay("2026-12-08", "en", { day: "numeric", month: "short" })).toBe("8 Dec");
  });

  it("gives other languages their own month names", () => {
    const hi = formatQuotationDay("2026-12-08", "hi");
    expect(hi).toMatch(/[ऀ-ॿ]/);
    expect(hi).not.toMatch(/Dec/);
  });
});

describe("quotation status filter", () => {
  it("shows today's English", () => {
    status = null;
    const html = render(h(QuotationsFilterBar));
    expect(html).toContain("All Status");
    expect(html).toContain('aria-label="Quotation status filter"');
    status = "SENT";
    expect(render(h(QuotationsFilterBar))).toContain(">Sent<");
  });

  it("follows the language", () => {
    status = null;
    const html = render(h(QuotationsFilterBar), HI, "hi");
    expect(html).toContain("सभी स्थिति");
    expect(html).toContain('aria-label="कोटेशन स्थिति फ़िल्टर"');
    expect(html).not.toContain("All Status");
    status = "SENT";
    expect(render(h(QuotationsFilterBar), HI, "hi")).toContain("भेजा गया");
  });
});
