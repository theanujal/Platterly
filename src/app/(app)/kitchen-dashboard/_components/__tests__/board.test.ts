import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { KITCHEN_NAMESPACES } from "../../kitchen-namespaces";
import { DeliveredCard, ProductionCard, formatDate, priority, type ProductionCardMenuSelection } from "../production-card";
import { ProductionList } from "../production-list";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/kitchen-dashboard", useSearchParams: () => new URLSearchParams() }));
vi.mock("../../actions", () => ({ setKitchenProductionStatusAction: async () => ({ ok: true }) }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
const AREA = areaMessages(EN, KITCHEN_NAMESPACES) as Messages;
function withOverrides(overrides: Record<string, string>): Messages {
  const copy = structuredClone(AREA);
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: Record<string, unknown> = copy;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys.at(-1)!] = value;
  }
  return copy;
}
const render = (el: React.ReactElement, messages: Messages = AREA, locale: Locale = "en") => renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el }));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const day = (d: number) => new Date(Date.UTC(2026, 11, d)); // event dates are stored as UTC midnight
const selection = (over: Partial<ProductionCardMenuSelection["event"]> = {}): ProductionCardMenuSelection & { event: { order: { orderNumber: string | null } | null } } => ({
  id: "ms_1",
  kitchenProductionStatus: "PENDING",
  event: { name: "AT-1", startDate: day(9), guestCount: 1, notes: null, customer: { name: "Meera Iyer" }, eventType: { name: "Birthday", menus: [] }, assignedKitchen: null, order: { orderNumber: "AT-0501" }, ...over },
});

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-04T06:00:00Z"), toFake: ["Date"] })); // 11:30 on 4 Dec in India
afterEach(() => vi.useRealTimers());

describe("kitchen board text (L2 area 3, Task 2)", () => {
  it("priority gives a code and a count, and the badge reads today's English", () => {
    expect(priority(day(4), "Asia/Kolkata")).toMatchObject({ code: "today", variant: "orange" });
    expect(priority(day(5), "Asia/Kolkata")).toMatchObject({ code: "tomorrow", variant: "info" });
    expect(priority(day(9), "Asia/Kolkata")).toMatchObject({ code: "inDays", days: 5, variant: "neutral" });
    expect(priority(day(1), "Asia/Kolkata")).toMatchObject({ code: "overdue", variant: "danger" });
    for (const [d, label] of [[4, "Today"], [5, "Tomorrow"], [9, "In 5 days"], [1, "Overdue"]] as const) {
      expect(text(render(h(ProductionCard, { menuSelection: selection({ startDate: day(d) }) })))).toContain(label);
    }
  });

  it("counts days in the kitchen's own zone, also while the UTC day is another one (#162)", () => {
    const badge = (d: number, timeZone: string) => text(renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages: AREA, timeZone, children: h(ProductionCard, { menuSelection: selection({ startDate: day(d) }) }) })));
    vi.setSystemTime(new Date("2026-12-04T21:30:00Z")); // 03:00 on 5 Dec in India, 16:30 on 4 Dec in New York
    expect(badge(4, "Asia/Kolkata")).toContain("Overdue");
    expect(badge(5, "Asia/Kolkata")).toContain("Today");
    expect(badge(6, "Asia/Kolkata")).toContain("Tomorrow");
    expect(badge(4, "America/New_York")).toContain("Today");
    vi.setSystemTime(new Date("2026-12-05T01:30:00Z")); // still 4 Dec, 20:30, in New York
    expect(badge(5, "America/New_York")).toContain("Tomorrow");
  });

  it("keeps the window sentence and its count in every form", () => {
    const t = createTranslator({ locale: "en", messages: en, namespace: "kitchenDashboard.window" });
    expect(t("today")).toBe("today");
    expect(t("days", { count: 1 })).toBe("today through the next 1 day");
    expect(t("days", { count: 2 })).toBe("today through the next 2 days");
    expect(t("days", { count: 30 })).toBe("today through the next 30 days"); // setKitchenRules caps the window at 30 days
  });

  it("cards and list rows show guests, menu and date as before, the guest count in place under another language", () => {
    for (const n of [0, 1, 250, 1000, 12500]) expect(text(render(h(ProductionCard, { menuSelection: selection({ guestCount: n }) })))).toContain(`${n} guests`); // raw number, as before (no grouping)
    const card = text(render(h(DeliveredCard, { menuSelection: selection({ guestCount: 80 }) })));
    expect(card).toContain("Birthday · 80 guests");
    const one = text(render(h(ProductionCard, { menuSelection: selection({ eventType: { name: "Birthday", menus: [{ menu: { name: "Gold" } }] } }) })));
    expect(one).toContain("Gold");
    expect(text(render(h(ProductionCard, { menuSelection: selection() })))).toContain("No menu assigned");
    const two = selection({ eventType: { name: "Birthday", menus: [{ menu: { name: "Gold" } }, { menu: { name: "Silver" } }] } });
    expect(text(render(h(ProductionCard, { menuSelection: two })))).toContain("Multiple menus");
    expect(text(render(h(ProductionCard, { menuSelection: selection() })))).toContain("View Details");
    const hi = text(render(h(ProductionCard, { menuSelection: selection({ guestCount: 250 }) }), withOverrides({ "kitchenDashboard.board.guests": "{count} मेहमान" }), "hi"));
    expect(hi).toContain("250 मेहमान");
  });

  it("formats the date as before in English and in the person's language otherwise", () => {
    expect(formatDate(new Date(Date.UTC(2026, 2, 5)), "en")).toBe(new Date(Date.UTC(2026, 2, 5)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
    expect(formatDate(new Date(Date.UTC(2026, 2, 5)), "ta")).not.toContain("Mar");
  });

  it("the list keeps its headers and the per-row link label", () => {
    const list = render(h(ProductionList, { menuSelections: [selection()] }));
    const t = text(list);
    for (const head of ["Order", "Customer", "Event type", "Menu", "Guests", "Date", "When", "Stage", "View details"]) expect(t).toContain(head);
    expect(list).toContain('aria-label="View details for Meera Iyer"');
    expect(list).toContain('aria-label="Kitchen production stage"');
  });
});
