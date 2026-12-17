import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { KeyedError } from "@/lib/errors";

// The quotation actions' messages, in the person's language. Sign-in, the database and the quotation module are stubbed: only the text is under test.
const lang = vi.hoisted(() => ({ locale: "en" as "en" | "hi" }));
const stubs = vi.hoisted(() => ({
  findFirst: vi.fn(),
  hasPermission: vi.fn(async () => false),
  createQuotation: vi.fn(async () => ({})),
  updateQuotation: vi.fn(async () => ({})),
  sendQuotation: vi.fn(),
  recallQuotation: vi.fn(),
  convertQuotationToOrder: vi.fn(),
}));

vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: "u1", name: "Owner" } }, organizationId: "org1" }),
  requirePermission: async () => undefined,
  hasPermission: stubs.hasPermission,
  canSee: async () => true,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/db", () => ({ prisma: { quotation: { findFirst: stubs.findFirst } } }));
vi.mock("@/lib/settings/timezone", () => ({ getTenantTimeZone: async () => "Asia/Kolkata" }));
vi.mock("@/modules/notifications/triggers", () => ({ onQuotationConverted: async () => undefined }));
vi.mock("@/modules/roles/keep-pricing", () => ({ DEFAULT_PRICING: {}, savedQuotationMealPrices: async () => new Map(), savedQuotationPricing: async () => ({}), withSavedMealPrices: (e: unknown) => e }));
vi.mock("@/modules/roles/redact", () => ({ pickerWithoutPrices: (p: unknown) => p }));
vi.mock("@/modules/orders/order", () => ({ syncOrderEvent: async () => undefined }));
vi.mock("@/modules/menu-approvals/approval-link", () => ({ ensureOrderMenuSelection: async () => undefined }));
vi.mock("@/modules/menus/menu", () => ({ getMenuPickerData: async () => null }));
vi.mock("@/modules/quotations/quotation", () => ({
  createQuotation: stubs.createQuotation,
  updateQuotation: stubs.updateQuotation,
  deleteQuotation: async () => undefined,
  sendQuotation: stubs.sendQuotation,
  recallQuotation: stubs.recallQuotation,
  markQuotationExpired: async () => undefined,
  convertQuotationToOrder: stubs.convertQuotationToOrder,
}));
// Hindi stand-ins for the new keys (the real drafts come in Task 6) over hi.json; English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  type M = Record<string, Record<string, unknown>>;
  const en = (await import("../../../../../packages/messages/en.json")).default as unknown as M;
  const hiJson = (await import("../../../../../packages/messages/hi.json")).default as unknown as M;
  const q = en.quotations as M;
  const o = hiJson.orders as M;
  const hi = {
    ...en,
    ...hiJson,
    orders: { ...o, form: { ...(o.form as M), fields: { ...((o.form as M).fields as M), venueLocation: "कार्यक्रम स्थल" } } },
    quotations: {
      ...q,
      form: { ...(q.form as M), errors: { ...((q.form as M).errors as M), tooSoon: "{days} दिन से कम दूर के कार्यक्रम का कोटेशन नहीं बनता। मालिक से कहें।" } },
      actions: { ...(q.actions as M), sentNotice: { emailed: "कोटेशन {email} पर ईमेल किया गया।", switchedOff: "भेजा गया, ईमेल बंद है।", noEmail: "भेजा गया, ग्राहक का ईमेल नहीं है।" } },
      errors: {
        locked: "कोटेशन भेजा जा चुका है, इसलिए बदला नहीं जा सकता।",
        cannotSend: "{status} कोटेशन नहीं भेजा जा सकता।",
        justAnswered: "ग्राहक ने अभी जवाब दिया, वापस नहीं ले सकते।",
        onlyAccepted: "सिर्फ़ स्वीकार किया कोटेशन ऑर्डर बनता है।",
        datesRequired: "ऑर्डर बनाने से पहले तारीखें डालें।",
        alreadyConverted: "यह कोटेशन पहले ही ऑर्डर बन चुका है।",
      },
    },
  };
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: lang.locale, messages: (lang.locale === "hi" ? hi : en) as never, namespace: namespace as never }) };
});

import hiJson from "../../../../../packages/messages/hi.json";
import { convertQuotationToOrderAction, createQuotationAction, recallQuotationAction, sendQuotationAction, updateQuotationAction } from "../actions";

const COMPLETE = { status: "SENT", eventTypeId: "e1", eventStartDate: new Date("2026-12-30"), eventEndDate: new Date("2026-12-30"), venue: "Lotus Hall", adultCount: 50 };
const OK_FORM = { customerId: "c1", eventTypeId: "e1", eventStartDate: "2026-12-30", eventEndDate: "2026-12-30", venue: "Lotus Hall", adultCount: "50" };
const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
};
const both = async <T>(run: () => Promise<T>) => {
  lang.locale = "en";
  const en = await run();
  lang.locale = "hi";
  const hi = await run();
  return { en, hi };
};

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T10:00:00+05:30"));
});
afterAll(() => vi.useRealTimers());
afterEach(() => {
  lang.locale = "en";
  vi.clearAllMocks();
  stubs.hasPermission.mockResolvedValue(false);
});

describe("quotation form actions: errors in the person's language (Review Focus 1, 3)", () => {
  it("a missing customer", async () => {
    const r = await both(() => createQuotationAction(form({ ...OK_FORM, customerId: "" })));
    expect(r.en).toEqual({ ok: false, error: "A Customer is required." });
    expect(r.hi).toEqual({ ok: false, error: hiJson.orders.form.errors.customerRequired });
  });

  it("a missing field, named as the form names it", async () => {
    const venue = await both(() => createQuotationAction(form({ ...OK_FORM, venue: "" })));
    expect(venue.en).toEqual({ ok: false, error: "Venue Location is required." });
    expect(venue.hi).toEqual({ ok: false, error: hiJson.orders.errors.missingField.replace("{field}", "कार्यक्रम स्थल") });
    const type = await both(() => createQuotationAction(form({ ...OK_FORM, eventTypeId: "" })));
    expect(type.en).toEqual({ ok: false, error: "Event Type is required." });
    expect(type.hi).toEqual({ ok: false, error: hiJson.orders.errors.missingField.replace("{field}", hiJson.orders.form.fields.eventType) });
    const adults = await both(() => createQuotationAction(form({ ...OK_FORM, adultCount: "0" })));
    expect(adults.en).toEqual({ ok: false, error: "Adults: enter at least 1 guest." });
    expect(adults.hi).toEqual({ ok: false, error: hiJson.orders.errors.adultsRequired });
    expect(stubs.createQuotation).not.toHaveBeenCalled();
  });

  it("an event tomorrow, with the number as a value; an Owner still saves", async () => {
    const r = await both(() => createQuotationAction(form({ ...OK_FORM, eventStartDate: "2026-12-16", eventEndDate: "2026-12-16" })));
    expect(r.en).toEqual({ ok: false, error: "Quotations can't normally be created or edited for an event less than 2 days away. Ask an Owner." });
    expect(r.hi).toEqual({ ok: false, error: "2 दिन से कम दूर के कार्यक्रम का कोटेशन नहीं बनता। मालिक से कहें।" });
    stubs.hasPermission.mockResolvedValue(true);
    expect(await createQuotationAction(form({ ...OK_FORM, eventStartDate: "2026-12-16", eventEndDate: "2026-12-16" }))).toEqual({ ok: true });
  });

  it("counts the 2 days from the kitchen's today, whatever the server's clock zone", async () => {
    // 01:30 on 16 Dec in India; a UTC server still says the 15th. An event on the 17th is 1 day away: refused.
    vi.setSystemTime(new Date("2026-12-15T20:00:00Z"));
    try {
      expect(await createQuotationAction(form({ ...OK_FORM, eventStartDate: "2026-12-17", eventEndDate: "2026-12-17" }))).toEqual({ ok: false, error: "Quotations can't normally be created or edited for an event less than 2 days away. Ask an Owner." });
      expect(await createQuotationAction(form({ ...OK_FORM, eventStartDate: "2026-12-18", eventEndDate: "2026-12-18" }))).toEqual({ ok: true });
    } finally {
      vi.setSystemTime(new Date("2026-12-15T10:00:00+05:30"));
    }
  });

  it("a locked quotation", async () => {
    stubs.findFirst.mockResolvedValue(COMPLETE);
    const r = await both(() => updateQuotationAction("q1", form(OK_FORM)));
    expect(r.en).toEqual({ ok: false, error: "This quotation has been sent, so it can't be edited. Recall it to edit it, then send it again." });
    expect(r.hi).toEqual({ ok: false, error: "कोटेशन भेजा जा चुका है, इसलिए बदला नहीं जा सकता।" });
  });
});

describe("quotation status actions: the module's refusals in the person's language", () => {
  // The module throws these (src/modules/quotations/__tests__/quotation.test.ts checks message, key and params).
  const refusal = (message: string, key: string, params?: Record<string, string>) => new KeyedError(message, { key, params });

  it("sending one already sent", async () => {
    stubs.findFirst.mockResolvedValue(COMPLETE);
    stubs.sendQuotation.mockRejectedValue(refusal("Cannot send a Quotation with status SENT.", "quotations.errors.cannotSend", { status: "SENT" }));
    const r = await both(() => sendQuotationAction("q1"));
    expect(r.en).toEqual({ ok: false, error: "Cannot send a Quotation with status SENT." });
    expect(r.hi).toEqual({ ok: false, error: "SENT कोटेशन नहीं भेजा जा सकता।" });
  });

  it("sending one with no venue on file", async () => {
    stubs.findFirst.mockResolvedValue({ ...COMPLETE, venue: null });
    const r = await both(() => sendQuotationAction("q1"));
    expect(r.en).toEqual({ ok: false, error: "Venue Location is required." });
    expect(r.hi).toEqual({ ok: false, error: hiJson.orders.errors.missingField.replace("{field}", "कार्यक्रम स्थल") });
    expect(stubs.sendQuotation).not.toHaveBeenCalled();
  });

  it("recalling one the customer just answered", async () => {
    stubs.recallQuotation.mockRejectedValue(refusal("This quotation was just answered by the customer, so it can't be recalled.", "quotations.errors.justAnswered"));
    const r = await both(() => recallQuotationAction("q1"));
    expect(r.en).toEqual({ ok: false, error: "This quotation was just answered by the customer, so it can't be recalled." });
    expect(r.hi).toEqual({ ok: false, error: "ग्राहक ने अभी जवाब दिया, वापस नहीं ले सकते।" });
  });

  it("converting: not accepted, no dates, already converted", async () => {
    stubs.findFirst.mockResolvedValue(COMPLETE);
    for (const [message, key, hi] of [
      ["Only an Accepted Quotation can be converted to an Order.", "quotations.errors.onlyAccepted", "सिर्फ़ स्वीकार किया कोटेशन ऑर्डर बनता है।"],
      ["Set this Quotation's Event Start/End Date before converting it to an Order.", "quotations.errors.datesRequired", "ऑर्डर बनाने से पहले तारीखें डालें।"],
      ["This quotation has already been converted to an order.", "quotations.errors.alreadyConverted", "यह कोटेशन पहले ही ऑर्डर बन चुका है।"],
    ]) {
      stubs.convertQuotationToOrder.mockRejectedValue(refusal(message, key));
      const r = await both(() => convertQuotationToOrderAction("q1"));
      expect(r.en, key).toEqual({ ok: false, error: message });
      expect(r.hi, key).toEqual({ ok: false, error: hi });
    }
  });

  it("an internal error says only 'something went wrong', in the person's language", async () => {
    stubs.findFirst.mockResolvedValue(COMPLETE);
    const leak = Object.assign(new Error("Invalid `prisma.quotation.update()` invocation in /src/modules/quotations/quotation.ts:612"), { name: "PrismaClientKnownRequestError" });
    stubs.convertQuotationToOrder.mockRejectedValue(leak);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await both(() => convertQuotationToOrderAction("q1"));
    spy.mockRestore();
    expect(r.en).toEqual({ ok: false, error: "Something went wrong." });
    expect(r.hi).toEqual({ ok: false, error: hiJson.orders.errors.somethingWrong });
    expect(JSON.stringify(r.hi)).not.toMatch(/prisma|src/i);
  });
});

describe("the send notice", () => {
  it("says where the quotation went, in the person's language", async () => {
    stubs.findFirst.mockResolvedValue(COMPLETE);
    stubs.sendQuotation.mockResolvedValue({ emailed: true, customerEmail: "priya@example.com" });
    const emailed = await both(() => sendQuotationAction("q1"));
    expect(emailed.en).toEqual({ ok: true, notice: "Quotation emailed to priya@example.com." });
    expect(emailed.hi).toEqual({ ok: true, notice: "कोटेशन priya@example.com पर ईमेल किया गया।" });
    stubs.sendQuotation.mockResolvedValue({ emailed: false, customerEmail: "priya@example.com" });
    const off = await both(() => sendQuotationAction("q1"));
    expect(off.en.notice).toBe("Marked as Sent, but no email went out because the Quotation email is switched off in Settings. Copy the link or send it on WhatsApp.");
    expect(off.hi.notice).toBe("भेजा गया, ईमेल बंद है।");
    stubs.sendQuotation.mockResolvedValue({ emailed: false, customerEmail: null });
    const none = await both(() => sendQuotationAction("q1"));
    expect(none.en.notice).toBe("Marked as Sent, but this customer has no email address. Copy the link or send it on WhatsApp.");
    expect(none.hi.notice).toBe("भेजा गया, ग्राहक का ईमेल नहीं है।");
  });
});
