import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";

// The notes call the router and server actions only on clicks; rendering needs neither.
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
vi.mock("../actions", () => ({ addCustomerNoteAction: vi.fn(), updateCustomerNoteAction: vi.fn(), deleteCustomerNoteAction: vi.fn() }));
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { CUSTOMERS_NAMESPACES } from "../customers-namespaces";
import { FilterableRows, type FilterableRow } from "../_components/customer-detail-client";
import { CustomerNotes, type NoteRow } from "../_components/customer-notes";
import { activityTitle, arrivalLabel } from "../profile-text";
import { stepKey } from "@/modules/menu-approvals/storefront-draft-constants";

type Messages = Record<string, Record<string, unknown>>;
const ALL = en as unknown as Messages;
const EN = areaMessages(ALL, CUSTOMERS_NAMESPACES) as Messages;
const C = ALL.customers as Messages;
// Fixed Hindi words for the pieces under test, laid over English, so the test doesn't depend on the drafts' wording.
const HI_CUSTOMERS = {
  ...C,
  profile: { ...C.profile, since: "{status, select, CUSTOMER {ग्राहक} other {लीड}} <b>{date}</b> से" },
  rows: { ...C.rows, allStatus: "सभी स्थिति", title: "{title} ({count})" },
  activity: { ...C.activity, noteAdded: "{author} ने एक नोट जोड़ा" },
  notes: { ...C.notes, empty: "अभी कोई नोट नहीं।", latestOf: "{total} में से नवीनतम {limit} दिखाए जा रहे हैं।" },
};
const HI_ALL: Messages = { ...ALL, customers: HI_CUSTOMERS, visitSource: { ...(ALL.visitSource as object), GOOGLE: "गूगल" } };
const HI: Messages = { ...EN, customers: HI_CUSTOMERS };

/** An untyped translator over the given catalogs (the typed one only knows keys of the app's declared messages). */
type T = { (key: string, params?: Record<string, string | number>): string; markup(key: string, params: Record<string, string | number | ((chunks: string) => string)>): string };
const tr = (messages: Messages, locale: Locale = "en") => createTranslator({ locale, messages, timeZone: "Asia/Kolkata" }) as unknown as T;
const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, "");

describe("profile header lines", () => {
  it("keep today's English", () => {
    const t = tr(ALL);
    expect(t.markup("customers.profile.since", { status: "CUSTOMER", date: "05 Nov 2026", b: (c: string) => c })).toBe("Customer Since 05 Nov 2026");
    expect(t.markup("customers.profile.since", { status: "LEAD", date: "05 Nov 2026", b: (c: string) => c })).toBe("Lead Since 05 Nov 2026");
    expect(t.markup("customers.profile.totalOrders", { count: "1000", b: (c: string) => c })).toBe("Total Orders 1000");
    expect(t.markup("customers.profile.arrivedFrom", { source: "Google (diwali-campaign)", b: (c: string) => c })).toBe("Arrived from Google (diwali-campaign)");
    expect(t("customers.profile.ip", { ip: "1.2.3.4" })).toBe("IP 1.2.3.4");
  });

  it("word the status in the person's language", () => {
    expect(tr(HI_ALL, "hi").markup("customers.profile.since", { status: "LEAD", date: "५ नव॰", b: (c: string) => c })).toBe("लीड ५ नव॰ से");
  });
});

describe("activity titles", () => {
  const t = tr(ALL);
  it("keep today's English, including an order with no number", () => {
    expect(activityTitle(t, { kind: "customer" })).toBe("Customer added");
    expect(activityTitle(t, { kind: "order", orderNumber: "ORD-12" })).toBe("Order ORD-12 created");
    expect(activityTitle(t, { kind: "order", orderNumber: null })).toBe("Order created");
    expect(activityTitle(t, { kind: "quotation" })).toBe("Quotation created");
    expect(activityTitle(t, { kind: "note", author: "Asha" })).toBe("Asha added a note");
    expect(activityTitle(t, { kind: "draft" })).toBe("Started an order on the public menu link");
  });

  it("keep the author's name as typed in another language", () => {
    expect(activityTitle(tr(HI_ALL, "hi"), { kind: "note", author: "Anoop" })).toBe("Anoop ने एक नोट जोड़ा");
  });
});

describe("arrival label", () => {
  it("adds the detail only when it says more than the source (compared with the English label)", () => {
    const t = tr(ALL);
    expect(arrivalLabel(t, "GOOGLE", "diwali-campaign")).toBe("Google (diwali-campaign)");
    expect(arrivalLabel(t, "GOOGLE", "google")).toBe("Google");
    expect(arrivalLabel(t, "DIRECT", null)).toBe("Direct or unknown");
    const hi = tr(HI_ALL, "hi");
    expect(arrivalLabel(hi, "GOOGLE", "google")).toBe("गूगल");
    expect(arrivalLabel(hi, "GOOGLE", "diwali-campaign")).toBe("गूगल (diwali-campaign)");
  });
});

describe("storefront step key", () => {
  it("clamps like stepLabel", () => {
    expect([0, 1, 2, 3, 9].map(stepKey)).toEqual(["details", "details", "menu", "review", "review"]);
  });
});

describe("tab lists (FilterableRows)", () => {
  const row = (id: string): FilterableRow => ({ id, searchText: id, status: "SENT", node: h("span", null, id) });
  const many = Array.from({ length: 1000 }, (_, i) => row(`r${i}`));
  const props = { title: "Orders", searchPlaceholder: "Search orders…", emptyLabel: "No orders yet for this customer." };

  it("keep today's English: count without grouping, empty text", () => {
    expect(text(render(h(FilterableRows, { ...props, rows: [] })))).toContain("Orders (0)");
    expect(text(render(h(FilterableRows, { ...props, rows: [] })))).toContain("No orders yet for this customer.");
    expect(text(render(h(FilterableRows, { ...props, rows: many })))).toContain("Orders (1000)");
    const withStatus = render(h(FilterableRows, { ...props, rows: [row("a")], statusOptions: [{ value: "SENT", label: "Sent" }] }));
    expect(withStatus).toContain('aria-label="Filter by status"');
    expect(text(withStatus)).toContain("All Status");
  });

  it("word the status filter in the person's language", () => {
    const html = render(h(FilterableRows, { ...props, rows: [row("a")], statusOptions: [{ value: "SENT", label: "भेजा" }] }), HI, "hi");
    expect(text(html)).toContain("सभी स्थिति");
    expect(text(html)).not.toContain("All Status");
  });
});

describe("customer notes", () => {
  const note = (n: number, edited = false): NoteRow => {
    const created = new Date(Date.UTC(2026, 10, n, 9, 30)).toISOString();
    return { id: `n${n}`, body: `Body ${n}: less oil`, authorName: "Anoop", createdAt: created, updatedAt: edited ? new Date(Date.UTC(2026, 10, n, 10, 30)).toISOString() : created };
  };
  const notes = [note(4), note(3), note(2, true), note(1)];

  it("keep today's English: the latest-of line, the edited marker, the empty text", () => {
    const html = text(render(h(CustomerNotes, { customerId: "c1", notes, canEdit: true, idPrefix: "side", limit: 3 })));
    expect(html).toContain("Showing the latest 3 of 4. All of them are in the Notes tab.");
    expect(html).toContain(" · edited");
    expect(html.match(/ · edited/g)).toHaveLength(1);
    expect(html).toContain("Add Note");
    expect(text(render(h(CustomerNotes, { customerId: "c1", notes: [], canEdit: false, idPrefix: "tab" })))).toContain("No notes yet.");
  });

  it("word the labels in the person's language and leave the note and author as typed", () => {
    const html = text(render(h(CustomerNotes, { customerId: "c1", notes, canEdit: true, idPrefix: "side", limit: 3 }), HI, "hi"));
    expect(html).toContain("4 में से नवीनतम 3 दिखाए जा रहे हैं।");
    expect(html).toContain("Body 4: less oil");
    expect(html).toContain("Anoop");
    expect(html).toContain(new Date(notes[0].createdAt).toLocaleTimeString("hi-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }));
    expect(text(render(h(CustomerNotes, { customerId: "c1", notes: [], canEdit: false, idPrefix: "tab" }), HI, "hi"))).toContain("अभी कोई नोट नहीं।");
  });
});
