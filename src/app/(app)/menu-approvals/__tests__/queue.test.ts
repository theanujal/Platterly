import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import hi from "../../../../../packages/messages/hi.json";
import { areaMessages } from "@/i18n/client-messages";
import { MENU_APPROVALS_NAMESPACES } from "../menu-approvals-namespaces";
import { MenuApprovalsFilterBar, statusFilterOptions } from "../_components/menu-approvals-filter-bar";
import { formatQueueDate } from "../_components/queue-format";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => "/menu-approvals", useSearchParams: () => new URLSearchParams() }));

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, MENU_APPROVALS_NAMESPACES) as Messages;
const HI_STATUS = (hi as unknown as Messages).menuApprovalStatus as Record<string, string>;
const render = (messages: Messages, locale: Locale) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: h(MenuApprovalsFilterBar) }));
const translator = (messages: Messages, namespace: string) => createTranslator({ locale: "en", messages, namespace: namespace as never }) as unknown as (key: string) => string;

describe("menu approvals queue text (L2 area 4, Task 2)", () => {
  it("lists today's 7 filter options in today's order under English", () => {
    const options = statusFilterOptions(translator(EN, "menuApprovals.filter")("all"), translator(EN, "menuApprovalStatus"));
    expect(options.map((o) => o.label)).toEqual([
      "All Status",
      "Needs Review",
      "Awaiting Customer Approval",
      "Customer Reviewing",
      "Changes Requested",
      "Customer Approved",
      "Approved & Sent to Kitchen",
    ]);
    expect(options.map((o) => o.value)).toEqual(["ALL", "DRAFT", "SENT_TO_CUSTOMER", "CUSTOMER_REVIEWING", "CHANGES_REQUESTED", "CUSTOMER_APPROVED", "FINAL_LOCKED"]);
  });

  it("takes the status names from the shared catalog, so Hindi gets the Hindi names", () => {
    const options = statusFilterOptions("सभी", (s) => HI_STATUS[s]);
    expect(options.slice(1).map((o) => o.label)).toEqual(Object.values(HI_STATUS));
  });

  it("renders the filter's label and accessible name from the catalog", () => {
    const html = render(EN, "en");
    expect(html).toContain("All Status");
    expect(html).toContain('aria-label="Menu approval status filter"');
    const fake = structuredClone(EN);
    (fake.menuApprovals.filter as Record<string, string>) = { all: "सभी स्थिति", ariaLabel: "मेनू स्वीकृति फ़िल्टर" };
    const hiHtml = render(fake, "hi");
    expect(hiHtml).toContain("सभी स्थिति");
    expect(hiHtml).toContain('aria-label="मेनू स्वीकृति फ़िल्टर"');
  });

  it("formats the queue's dates as today in English and in the person's language otherwise", () => {
    const date = new Date("2026-03-05T06:00:00Z");
    expect(formatQueueDate(date, "en")).toBe(date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }));
    expect(formatQueueDate(date, "en")).toBe("5 Mar 2026");
    expect(formatQueueDate(date, "hi")).toContain("2026");
    expect(formatQueueDate(date, "hi")).not.toContain("Mar");
  });
});
