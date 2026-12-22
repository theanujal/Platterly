import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { STAFF_NAMESPACES } from "../staff-namespaces";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

// The request's language and messages, read by the mocked next-intl/server below.
const req = vi.hoisted(() => ({ locale: "en" as Locale, messages: {} as Record<string, unknown> }));
const data = vi.hoisted(() => ({ staff: [] as unknown[], members: [] as unknown[], events: [] as unknown[] }));

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: req.locale, messages: req.messages as never, namespace: namespace as never }),
    getLocale: async () => req.locale,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/staff" }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId: "org" }), requirePermission: async () => {}, hasPermission: async () => true }));
vi.mock("@/modules/employees/staff-member", () => ({ listStaffMembers: async () => data.staff }));
vi.mock("@/modules/employees/assignment", () => ({ listAssignableMembers: async () => data.members, listUpcomingSchedule: async () => data.events }));
vi.mock("../actions", () => ({ createStaffMemberAction: async () => ({ ok: true }), updateStaffMemberAction: async () => ({ ok: true }), deleteStaffMemberAction: async () => ({ ok: true }) }));

import StaffPage from "../page";
import { StaffMemberForm } from "../_components/staff-member-dialogs";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments; a plural keeps its shape so the count still picks a branch. */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    const plural = node.match(/^\{(\w+), plural,/);
    if (plural) return `{${plural[1]}, plural, one {हि·${path}.one #} other {हि·${path}.other #}}`;
    return [`हि·${path}`, ...(node.match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const MOVED = ["staff", "staffingStatus", "staffDuty"] as const;
const HI: Messages = { ...EN, ...Object.fromEntries(MOVED.map((ns) => [ns, fakeHindi(EN[ns], ns)])), shell: { ...EN.shell, nav: fakeHindi(EN.shell.nav, "shell.nav") as Record<string, unknown> } };
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const NAV = EN.shell.nav as Record<string, string>;
const CHECKED = [...leaves({ ...EN.staff, meta: {} }), ...leaves(EN.staffingStatus), ...leaves(EN.staffDuty), NAV.dashboard, NAV.staff];

// Class names go first: some hold ">" (Tailwind variants) and would leak into the text.
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
/** English words of the moved catalogs still shown (text and aria-labels; fake markers removed; ICU sentences skipped). */
const englishLeft = (html: string) => {
  // The phone library's own country-picker label (shared PhoneInput, English in every area) is not this page's text.
  const labels = [...html.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]).filter((l) => l !== "Phone number country");
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return CHECKED.filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const wrap = (el: ReactElement, messages: Messages, locale: Locale) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(messages, STAFF_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
async function page(sp: { days?: string; q?: string; page?: string } = {}, locale: Locale = "en") {
  const messages = locale === "en" ? EN : HI;
  Object.assign(req, { locale, messages });
  return wrap(await StaffPage({ searchParams: Promise.resolve(sp) }), messages, locale);
}
const form = (edit: boolean, locale: Locale = "en") =>
  wrap(
    h(StaffMemberForm, {
      initialValues: { name: "Arjun Nair", phone: "+919800000101", defaultDuty: "KITCHEN", notes: "", isActive: !edit },
      // The caller words the submit button (the dialogs pass staff.drawer.add / save).
      submitLabel: locale === "en" ? (edit ? "Save changes" : "Add staff member") : "हि·submit",
      onSubmit: async () => ({ ok: true as const }),
      onSuccess: () => {},
      onCancel: () => {},
    }),
    locale === "en" ? EN : HI,
    locale,
  );

const member = (id: string, name: string, defaultDuty: string, isActive = true, assignments = 0) => ({ id, name, phone: "+919800000101", defaultDuty, notes: null, isActive, _count: { assignments } });
const STAFF4 = [member("s1", "Arjun Nair", "KITCHEN", true, 1), member("s2", "Divya Pillai", "SERVING"), member("s3", "Meena Iyer", "EVENT_MANAGER"), member("s4", "Old Keeper", "STORE", false)];
const MEMBERS3 = [
  { id: "m1", name: "Asha Owner", role: "owner" },
  { id: "m2", name: "Binu Manager", role: "manager" },
  { id: "m3", name: "Chitra Cook", role: "kitchen" },
];
const STAFFING = ["NOT_STARTED", "IN_PROGRESS", "COMPLETE"] as const;
const EVENTS12 = Array.from({ length: 12 }, (_, i) => ({
  id: `ev${i}`,
  orderId: i < 4 ? `o${i}` : null,
  orderNumber: i < 4 ? `L2S-0${i + 1}` : null,
  name: `Plain event ${i + 1}`,
  customer: "Ravi Menon",
  startDate: new Date(Date.UTC(2026, 11, 23 + i)),
  guestCount: i === 2 ? null : 50 + i,
  eventManagerName: i % 3 === 0 ? "Meena Iyer" : null,
  staffing: STAFFING[i % 3],
}));
const set = (staff: unknown[], members: unknown[], events: unknown[]) => Object.assign(data, { staff, members, events });

describe("Staff page text (L2 area 6, Task 2)", () => {
  describe("English stays as it is today", () => {
    it("page 1 of 2, 4 members, 3 team members", async () => {
      set(STAFF4, MEMBERS3, EVENTS12);
      const html = await page();
      expect(html).toMatchSnapshot();
      for (const s of ["In next 3 days", "Upcoming Events (Next 3 Days)", "Showing 1–10 of 12", "Page 1 of 2", "4 members", "3 members", "Needs attention", "“Manage Staffing”"]) expect(text(html)).toContain(s);
    });
    it("page 2, 14 days", async () => {
      set(STAFF4, MEMBERS3, EVENTS12);
      const html = await page({ days: "14", page: "2" });
      expect(html).toMatchSnapshot();
      for (const s of ["Showing 11–12 of 12", "Page 2 of 2", "Next 14 days", "In next 14 days"]) expect(text(html)).toContain(s);
    });
    it("1 member, 1 team member, 7 days, search", async () => {
      set([STAFF4[0]], [MEMBERS3[0]], EVENTS12.slice(0, 2));
      const html = await page({ days: "7", q: "L2S-01" });
      expect(html).toMatchSnapshot();
      expect(text(html)).toContain("1 member ");
      expect(text(html)).toContain("Next 7 days");
    });
    it("no match, and nothing at all", async () => {
      set([], MEMBERS3, EVENTS12);
      expect(text(await page({ q: "zzz" }))).toContain("No events match your search.");
      set([], MEMBERS3, []);
      const html = await page({ days: "7" });
      expect(html).toMatchSnapshot();
      for (const s of ["No events in the next 7 days.", "No staff added yet."]) expect(text(html)).toContain(s);
    });
    it("the Add and Edit drawer forms", () => {
      expect(form(false)).toMatchSnapshot("add");
      expect(form(true)).toMatchSnapshot("edit");
    });
  });

  // #179 (Sharath 2026-12-22, after Task 0): the two staff cards always stack, so the staff table gets the full width.
  it("stacks the Operational Staff and Team cards at every width", async () => {
    set(STAFF4, MEMBERS3, EVENTS12);
    expect(await page()).not.toContain("xl:grid-cols-2");
  });

  describe("Hindi comes from the keys", () => {
    it("page 1: no English left, counts, statuses, duties, typed text and the date", async () => {
      set(STAFF4, MEMBERS3, EVENTS12);
      const html = await page({}, "hi");
      expect(englishLeft(html)).toEqual([]);
      for (const s of [
        "हि·staff.operational.members.other 4",
        "हि·staff.team.members.other 3",
        "हि·staff.stats.inNextDays 3",
        "हि·staff.schedule.title 3",
        "हि·staff.schedule.showing 1 10 12",
        "हि·staff.schedule.page 1 2",
        "हि·staffingStatus.COMPLETE",
        "हि·staffingStatus.NOT_STARTED",
        "हि·staffDuty.KITCHEN",
        "हि·staff.filters.range 3",
        "हि·shell.nav.staff",
      ])
        expect(text(html)).toContain(s);
      for (const kept of ["Arjun Nair", "Old Keeper", "Ravi Menon", "L2S-01", "Plain event 5", "Meena Iyer", "Asha Owner"]) expect(html).toContain(kept);
      expect(html).toContain(new Date(Date.UTC(2026, 11, 23)).toLocaleDateString("hi-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }));
      expect(html).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d+ Dec/);
    });
    it("1 member, page 2, the empty lines", async () => {
      set([STAFF4[0]], [MEMBERS3[0]], EVENTS12);
      const two = await page({ days: "14", page: "2" }, "hi");
      expect(englishLeft(two)).toEqual([]);
      for (const s of ["हि·staff.operational.members.one 1", "हि·staff.team.members.one 1", "हि·staff.schedule.showing 11 12 12", "हि·staff.filters.range 14"]) expect(text(two)).toContain(s);
      set([], MEMBERS3, EVENTS12);
      expect(text(await page({ q: "zzz" }, "hi"))).toContain("हि·staff.schedule.noMatch");
      set([], MEMBERS3, []);
      const none = await page({ days: "7" }, "hi");
      expect(englishLeft(none)).toEqual([]);
      for (const s of ["हि·staff.schedule.none 7", "हि·staff.operational.empty"]) expect(text(none)).toContain(s);
    });
    it("the drawer form", () => {
      for (const edit of [false, true]) {
        const html = form(edit, "hi");
        expect(englishLeft(html)).toEqual([]);
        expect(text(html)).toContain(edit ? "हि·staff.drawer.activeOff" : "हि·staff.drawer.activeOn");
        expect(text(html)).toContain("हि·staffDuty.KITCHEN");
      }
    });
  });
});
