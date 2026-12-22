import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import type { Translate } from "@/lib/errors";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { STAFF_NAMESPACES } from "../staff-namespaces";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

// The request's language and messages, read by the mocked next-intl/server below.
const req = vi.hoisted(() => ({ locale: "en" as Locale, messages: {} as Record<string, unknown> }));
const data = vi.hoisted(() => ({
  counts: {} as Record<string, number>,
  manager: null as string | null,
  rows: [] as unknown[],
  address: null as unknown,
  slots: { orderStatus: null as string | null, slots: [] as unknown[] },
  picks: [] as unknown[],
  people: [] as unknown[],
  event: null as unknown,
}));

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: req.locale, messages: req.messages as never, namespace: namespace as never }),
    getLocale: async () => req.locale,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/staff", notFound: () => { throw new Error("404"); } }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId: "org", session: { user: { id: "u" } } }), requirePermission: async () => {}, hasPermission: async () => true }));
vi.mock("@/modules/locations/active-location", () => ({ assertKitchenAtMyLocation: async () => {} }));
vi.mock("@/lib/db", () => ({
  prisma: {
    event: {
      findFirstOrThrow: async () => ({ eventManagerName: data.manager, startDate: new Date("2026-12-24T00:00:00Z") }),
      findFirst: async () => data.event,
    },
  },
}));
vi.mock("@/modules/employees/staff-counts", () => ({ getStaffCounts: async () => data.counts }));
vi.mock("@/modules/employees/assignment", () => ({ listEventAssignments: async () => data.picks, listManagerSuggestions: async () => ["Meena Iyer", "Sharath Kumar"] }));
vi.mock("@/modules/employees/availability", () => ({ listPickablePeople: async () => data.people }));
vi.mock("@/modules/logistics/logistics", () => ({ listLogistics: async () => data.rows, getDeliveryAddress: async () => data.address, getLogisticsSlots: async () => data.slots }));
vi.mock("../event-ops-actions", () => ({ saveStaffCountsAction: async () => ({ ok: true }), saveLogisticsAction: async () => ({ ok: true }), assignStaffAction: async () => ({ ok: true }), removeAssignmentAction: async () => ({ ok: true }) }));

import { EventOps } from "../_components/event-ops";
import { bookingText } from "../_components/staff-picks";
import EventStaffingPage from "../events/[eventId]/page";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments; a plural keeps its shape so the count still picks a branch. */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    const plural = node.match(/^\{(\w+), plural,/);
    if (plural) return `{${plural[1]}, plural, one {हि·${path}.one #} other {हि·${path}.other #}}`;
    return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const MOVED = ["staffing", "staffDuty", "dispatchStatus", "setupStatus", "mealType"] as const;
const ORDERS = EN.orders as Record<string, Record<string, unknown>>;
const STAFF = EN.staff as Record<string, unknown>;
const NAV = EN.shell.nav as Record<string, string>;
const HI: Messages = {
  ...EN,
  ...Object.fromEntries(MOVED.map((ns) => [ns, fakeHindi(EN[ns], ns)])),
  staff: { ...STAFF, event: fakeHindi(STAFF.event, "staff.event") },
  orders: { ...ORDERS, form: { ...ORDERS.form, slotTitle: "हि·slotTitle {day} {meal}" } },
  shell: { ...EN.shell, nav: fakeHindi(NAV, "shell.nav") as Record<string, unknown> },
  common: { ...EN.common, saving: "हि·common.saving" },
};
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
// Vehicle types stay English in every language (decision 4), and "Other" is also a meal and a vehicle type: left out of the scan.
const CHECKED = [...MOVED.flatMap((ns) => leaves(EN[ns])), ...leaves(STAFF.event), NAV.dashboard, NAV.staff].filter((s) => s !== "Other");

// Class names go first: some hold ">" (Tailwind variants) and would leak into the text.
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
/** English words of the moved catalogs still shown (text, aria-labels and placeholders; fake markers removed; ICU sentences skipped). */
const englishLeft = (html: string) => {
  const labels = [...html.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]);
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return CHECKED.filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const wrap = (el: ReactElement, messages: Messages, locale: Locale, namespaces: readonly string[]) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(messages, namespaces) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
/** The cards as the Staff event page (`/staff/events/<id>`) or the order's Staffing tab (`/orders/<id>`) gets them. */
async function ops(locale: Locale = "en", namespaces: readonly string[] = STAFF_NAMESPACES) {
  const messages = locale === "en" ? EN : HI;
  Object.assign(req, { locale, messages });
  return wrap(await EventOps({ organizationId: "org", eventId: "ev", orderId: "ord" }), messages, locale, namespaces);
}

const DISPATCHED_AT = "2026-12-24T03:30:00.000Z";
const DELIVERED_AT = "2026-12-24T05:15:00.000Z";
const row = (slotKey: string, over: Record<string, unknown> = {}) => ({
  slotKey,
  dispatchedAt: new Date(DISPATCHED_AT),
  deliveredAt: new Date(DELIVERED_AT),
  vehicleType: "Van",
  vehicleNumber: "KA05XY9876",
  driverName: "Ramesh",
  driverPhone: "+919900097016",
  dispatchPlannedAt: new Date("2026-12-24T09:00:00Z"),
  dispatchStatus: "DELIVERED",
  setupStatus: "DONE",
  setupTime: new Date("2026-12-24T10:00:00Z"),
  ...over,
});
const ADDRESS = { venue: "Lakeview Hall", address: "4 Park Street, Kochi", contact: "Anita 98000", instructions: "Gate 2", days: [] };
const BOOKINGS = [
  { label: "DK-0004", meals: [{ date: "2026-12-26", mealType: "LUNCH" }] },
  { label: "DK-0007", meals: [{ date: "2026-12-27", mealType: "DINNER" }, { date: "2026-12-28", mealType: "LUNCH" }, { date: "2026-12-29", mealType: "BREAKFAST" }] },
];
const PEOPLE = [{ key: "s:k", staffMemberId: "k", memberId: null, name: "Kiran Das", defaultDuty: "SETUP", bookings: BOOKINGS }];

/** One record, sent to the kitchen, delivered: 2 cooks + 3 serving + 0 setup + the manager = 6 people; 2 of 2 cooks picked. */
function single() {
  Object.assign(data, {
    counts: { KITCHEN: 2, SERVING: 3, SETUP: 0 },
    manager: "Meena Iyer",
    rows: [row("")],
    address: ADDRESS,
    slots: { orderStatus: "SENT_TO_KITCHEN", slots: [] },
    picks: [{ id: "a1", name: "Arjun Nair", duty: "KITCHEN" }, { id: "a2", name: "Divya Pillai", duty: "KITCHEN" }],
    people: PEOPLE,
  });
}
/** Two events on two days (venue per event): 1 serving, no manager = 1 person; the second event has no record yet. */
function perEvent() {
  Object.assign(data, {
    counts: { KITCHEN: 0, SERVING: 1, SETUP: 0 },
    manager: null,
    rows: [row("2026-12-24-LUNCH", { dispatchStatus: "DISPATCHED", deliveredAt: null, vehicleType: "Tempo" })],
    address: { ...ADDRESS, days: [{ key: "2026-12-25-DINNER", date: "2026-12-25", meal: "DINNER", venue: null, address: null, contact: null, instructions: null }] },
    slots: {
      orderStatus: "SENT_TO_KITCHEN",
      slots: [
        { key: "2026-12-24-LUNCH", date: "2026-12-24", mealType: "LUNCH", title: "Day 1 · Lunch" },
        { key: "2026-12-25-DINNER", date: "2026-12-25", mealType: "DINNER", title: "Day 2 · Dinner" },
      ],
    },
    picks: [],
    people: PEOPLE,
  });
}
function closed(orderStatus: "APPROVED" | "COMPLETED") {
  Object.assign(data, { counts: { KITCHEN: 0, SERVING: 0, SETUP: 0 }, manager: null, rows: [], address: null, slots: { orderStatus, slots: [] }, picks: [], people: [] });
}

const tMealHi = createTranslator({ locale: "hi", messages: { mealType: fakeHindi(EN.mealType, "mealType") } as never, namespace: "mealType" as never }) as unknown as Translate;
const hiDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("hi-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const hiStamp = (iso: string) => new Date(iso).toLocaleString("hi-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

async function eventPage(locale: Locale = "en") {
  const messages = locale === "en" ? EN : HI;
  Object.assign(req, { locale, messages });
  const el = await EventStaffingPage({ params: Promise.resolve({ eventId: "ev" }) });
  // Only the header: EventOps is checked above, on its own.
  return wrap(h("div", null, ...(el.props.children as ReactElement[]).slice(0, 2)), messages, locale, STAFF_NAMESPACES);
}
const EVENT = { id: "ev", name: "Menon Two-Day Festival", order: { id: "ord", orderNumber: "L2S-02" }, customer: { name: "Ravi Menon" }, startDate: new Date("2026-12-24T00:00:00Z"), endDate: new Date("2026-12-25T00:00:00Z"), guestCount: 1500, venue: "Lakeview Hall", assignedKitchenId: null };

describe("Staffing and Logistics cards text (L2 area 6, Task 3)", () => {
  describe("English stays as it is today", () => {
    it("one record, delivered, picks", async () => {
      single();
      const html = await ops();
      expect(html).toMatchSnapshot();
      for (const s of ["Staffing (6 people)", "2 of 2 picked", "0 of 3 picked", "0 picked", "Left ", "Delivered ", "Save logistics", "Contact: Anita 98000"]) expect(text(html)).toContain(s);
    });
    it("two events, 1 person", async () => {
      perEvent();
      const html = await ops();
      expect(html).toMatchSnapshot();
      for (const s of ["Staffing (1 person)", "2 events, each delivered and set up on its own.", "Day 1 · Lunch", "Day 2 · Dinner", "Save Day 1 · Lunch", "Venue details pending"]) expect(text(html)).toContain(s);
    });
    it("not sent to the kitchen yet, and completed", async () => {
      closed("APPROVED");
      expect(await ops()).toMatchSnapshot("notYet");
      closed("COMPLETED");
      expect(await ops()).toMatchSnapshot("completed");
    });
    it("the booking hint", () => {
      expect(bookingText(BOOKINGS)).toMatchSnapshot();
    });
    it("the event page header", async () => {
      data.event = EVENT;
      const html = await eventPage();
      expect(html).toMatchSnapshot();
      expect(text(html)).toContain("1500 guests");
    });
  });

  describe("Hindi comes from the keys, on both pages", () => {
    for (const [page, namespaces] of [["/staff/events/<id>", STAFF_NAMESPACES], ["/orders/<id> Staffing tab", ORDERS_NAMESPACES]] as const) {
      it(`one record, delivered: ${page}`, async () => {
        single();
        const html = await ops("hi", namespaces);
        expect(englishLeft(html)).toEqual([]);
        for (const s of [
          "हि·staffing.counts.title.other 6",
          "हि·staffing.picks.picked 2 2",
          "हि·staffing.picks.picked 0 3",
          "हि·staffing.picks.pickedOnly 0",
          "हि·staffDuty.KITCHEN",
          "हि·dispatchStatus.DELIVERED",
          "हि·setupStatus.DONE",
          "हि·staffing.logistics.contact Anita 98000",
          `हि·staffing.logistics.left ${hiStamp(DISPATCHED_AT)}`,
          `हि·staffing.logistics.delivered ${hiStamp(DELIVERED_AT)}`,
          hiDay("2026-12-24"),
        ])
          expect(text(html)).toContain(s);
        // Typed text and the vehicle type stay as they are (decision 4).
        for (const kept of ["Meena Iyer", "Arjun Nair", "Lakeview Hall, 4 Park Street, Kochi", "Gate 2", "KA05XY9876", "Ramesh", ">Van<"]) expect(html).toContain(kept);
        // The saved status stays the enum; only its words change.
        expect(html).toContain('value="DELIVERED"');
      });
      it(`two events, 1 person: ${page}`, async () => {
        perEvent();
        const html = await ops("hi", namespaces);
        expect(englishLeft(html)).toEqual([]);
        for (const s of ["हि·staffing.counts.title.one 1", "हि·staffing.logistics.events 2", "हि·slotTitle 1 हि·mealType.LUNCH", "हि·slotTitle 2 हि·mealType.DINNER", "हि·staffing.logistics.saveEvent हि·slotTitle 1 हि·mealType.LUNCH", "हि·staffing.logistics.venuePending", "हि·dispatchStatus.DISPATCHED"]) expect(text(html)).toContain(s);
        expect(html).toContain(">Tempo<");
      });
    }
    it("not sent to the kitchen yet, and completed", async () => {
      closed("APPROVED");
      const notYet = await ops("hi");
      expect(englishLeft(notYet)).toEqual([]);
      expect(text(notYet)).toContain("हि·staffing.logistics.notYet");
      closed("COMPLETED");
      const done = await ops("hi");
      expect(englishLeft(done)).toEqual([]);
      expect(text(done)).toContain("हि·staffing.logistics.completed");
    });
    it("the booking hint: order labels and separators kept, Hindi day and meal", () => {
      const s = bookingText(BOOKINGS, tMealHi, "hi");
      expect(s).toBe(`DK-0004 · ${hiDay("2026-12-26")} हि·mealType.LUNCH; DK-0007 · ${hiDay("2026-12-27")} हि·mealType.DINNER · ${hiDay("2026-12-28")} हि·mealType.LUNCH +1`);
    });
    it("the event page header", async () => {
      data.event = EVENT;
      const html = await eventPage("hi");
      expect(englishLeft(html)).toEqual([]);
      for (const s of [`हि·staff.event.dateRange ${hiDay("2026-12-24")} ${hiDay("2026-12-25")}`, "हि·staff.event.guests 1500", "हि·shell.nav.staff", "L2S-02 · Ravi Menon", "Lakeview Hall"]) expect(text(html)).toContain(s);
    });
  });
});
