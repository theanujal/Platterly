import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import type { QuotationStatus } from "@/generated/prisma/enums";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { QUOTATIONS_NAMESPACES } from "../quotations-namespaces";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("../actions", () => ({}));
const { QuotationLockBanner } = await import("../_components/quotation-lock-banner");
const { QuotationMenuNotices } = await import("../_components/quotation-menu-notices");
const { QuotationStatusActions } = await import("../[id]/_components/quotation-status-actions");

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, QUOTATIONS_NAMESPACES) as Messages;
const q = (EN.quotations ?? {}) as Messages;
// Fixed Hindi words for the pieces under test, laid over English, so the test doesn't depend on the drafts' wording.
const HI: Messages = {
  ...EN,
  quotations: {
    ...q,
    lock: { ...(q.lock ?? {}), SENT: "कोटेशन भेजा जा चुका है।" },
    notices: { ...(q.notices ?? {}), REJECTED: "ग्राहक ने यह कोटेशन अस्वीकार किया।", outsideDays: "भोजन {days} को है, तारीखों के बाहर।" },
    actions: { ...(q.actions ?? {}), send: "कोटेशन भेजें" },
  },
};

const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

const RECALL = "Recall it to edit. The customer's link stops working until you send it again.";
// Today's English, copied from quotation-lock-banner.tsx before the change.
const LOCK: [QuotationStatus, string, string][] = [
  ["SENT", "The quotation has been sent, so it is read-only.", RECALL],
  ["VIEWED", "The customer has opened this quotation, so it is read-only.", RECALL],
  ["ACCEPTED", "The customer accepted this quotation, so it is read-only.", "Convert it to an order to continue."],
  ["REJECTED", "The customer rejected this quotation, so it is read-only.", ""],
  ["EXPIRED", "This quotation has expired, so it is read-only.", ""],
];
const AGAIN = "Recall the quotation to change it; send it again afterwards.";
// Today's English, copied from quotation-menu-notices.tsx before the change.
const STAGE: [QuotationStatus | undefined, string][] = [
  ["SENT", `This quotation is with the customer, so the menu is read-only. ${AGAIN}`],
  ["VIEWED", `The customer has opened this quotation, so the menu is read-only. ${AGAIN}`],
  ["ACCEPTED", "The customer accepted this quotation. Convert it to an order to continue: the menu built here moves into the order's Menu Approval tab."],
  ["REJECTED", "The customer rejected this quotation."],
  ["EXPIRED", "This quotation has expired."],
  [undefined, "Build the menu for this quotation: plan the meals for each event date and pick the dishes. The price comes from the Pricing tab, and nothing reaches the customer until you send it."],
];
const notices = (over: Partial<Parameters<typeof QuotationMenuNotices>[0]> = {}) =>
  h(QuotationMenuNotices, { status: "DRAFT", outsideDays: [], noDates: false, noAdults: false, ...over });

describe("lock banner", () => {
  it.each(LOCK)("keeps today's English for %s", (status, title, body) => {
    const html = render(h(QuotationLockBanner, { quotationId: "q1", status }));
    expect(html).toContain(`>${title}<`);
    if (body) expect(html).toContain(`>${body}<`);
    expect(html.includes("Recall to edit")).toBe(status === "SENT" || status === "VIEWED");
  });

  it("shows nothing for a draft", () => {
    expect(render(h(QuotationLockBanner, { quotationId: "q1", status: "DRAFT" }))).toBe("");
  });

  it("follows the language", () => {
    const html = render(h(QuotationLockBanner, { quotationId: "q1", status: "SENT" }), HI, "hi");
    expect(html).toContain("कोटेशन भेजा जा चुका है।");
    expect(html).not.toContain("The quotation has been sent");
  });
});

describe("menu notices", () => {
  it.each(STAGE)("keeps today's English stage banner for %s", (status, text) => {
    expect(render(notices({ status }))).toContain(`<span>${text}</span>`);
  });

  it("keeps both Changes Requested forms, the customer's words as typed", () => {
    expect(render(notices({ status: "CHANGES_REQUESTED", customerMessage: "Add one more sweet." }))).toContain("<span>The customer asked for changes: “Add one more sweet.” Update the menu, then send the quotation again.</span>");
    expect(render(notices({ status: "CHANGES_REQUESTED" }))).toContain("<span>The customer asked for changes. Update the menu, then send the quotation again.</span>");
    expect(render(notices({ status: "CHANGES_REQUESTED", customerMessage: "ஒரு இனிப்பு கூடுதல்" }), HI, "ta")).toContain("ஒரு இனிப்பு கூடுதல்");
  });

  it("keeps the three plan alerts, days joined with a comma", () => {
    const html = render(notices({ noDates: true, outsideDays: ["2027-01-20", "2027-01-21"], noAdults: true }));
    expect(html).toContain("<span>Set the event date in Order Details first. The menu is planned for each event day.</span>");
    expect(html).toContain("<span>Meals are planned on 20 Jan, 21 Jan, outside the event dates. They are still priced; move the event dates or remove those meals.</span>");
    expect(html).toContain("<span>No adults are entered, so the menu price is nothing. Add the guests in Order Details.</span>");
    expect(render(notices({ outsideDays: ["2027-01-20"] }))).toContain("Meals are planned on 20 Jan, outside");
  });

  it("follows the language, dates included", () => {
    expect(render(notices({ status: "REJECTED" }), HI, "hi")).toContain("ग्राहक ने यह कोटेशन अस्वीकार किया।");
    const html = render(notices({ outsideDays: ["2027-01-20"] }), HI, "hi");
    expect(html).toMatch(/भोजन 20 जन[^ ]* को है/);
    expect(html).not.toContain("Jan");
  });
});

describe("status buttons", () => {
  const buttons = (status: QuotationStatus, hasOrder = false, messages: Messages = EN, locale: Locale = "en") =>
    render(h(QuotationStatusActions, { quotationId: "q1", status, hasOrder }), messages, locale);

  it("keeps today's English per status", () => {
    const draft = buttons("DRAFT");
    for (const label of ["Send Quotation", "Mark Expired", "Delete"]) expect(draft).toContain(label);
    expect(draft).not.toContain("Convert to Order");
    expect(buttons("ACCEPTED")).toContain("Convert to Order");
    expect(buttons("ACCEPTED", true)).toContain("View Order");
    expect(buttons("REJECTED")).not.toContain("Mark Expired");
  });

  it("follows the language", () => {
    expect(buttons("DRAFT", false, HI, "hi")).toContain("कोटेशन भेजें");
  });
});
