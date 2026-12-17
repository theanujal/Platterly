import { describe, expect, it } from "vitest";
import { createTranslator } from "use-intl";
import { overlay, type Tree } from "../index";
import { displayParams, notificationLine } from "../notification-line";
import en from "../en.json";
import hi from "../hi.json";
import ta from "../ta.json";
import ml from "../ml.json";

// hi/ta/ml have no `notifications` drafts yet (Task 6): a test-only fixture stands in for them.
const FIXTURE: Record<string, Tree> = {
  hi: { notifications: { orderNew: { title: "नया ऑर्डर", message: "{customerName} की ओर से {orderNumber, select, none {एक ऑर्डर} other {ऑर्डर {orderNumber}}}{eventDate, select, none {} other { ({eventDate} के लिए)}}।" } } },
  ta: { notifications: { trialEnding: { title: "{days, plural, one {# நாளில்} other {# நாட்களில்}} சோதனை முடிகிறது", message: "இலவச சோதனை {days, plural, one {# நாளில்} other {# நாட்களில்}} முடிகிறது." } } },
  ml: { notifications: { trialEnding: { title: "ട്രയൽ {days, plural, one {# ദിവസത്തിൽ} other {# ദിവസത്തിൽ}} തീരും", message: "സൗജന്യ ട്രയൽ {days, plural, one {# ദിവസത്തിൽ} other {# ദിവസത്തിൽ}} തീരും." } } },
};
const CATALOG: Record<string, Tree> = { en: {}, hi: hi as Tree, ta: ta as Tree, ml: ml as Tree };

function translator(locale: string) {
  const messages = overlay(overlay(en as Tree, CATALOG[locale]), FIXTURE[locale] ?? {});
  return createTranslator({ locale, messages, timeZone: "Asia/Kolkata" } as never) as unknown as Parameters<typeof notificationLine>[0];
}

const STORED = { title: "New order", message: "Order A-1 from Ravi." };

describe("notificationLine", () => {
  it("en: returns the stored text even when it differs from the catalog", () => {
    const item = { title: "Stored title", message: "Stored message", textKey: "orderNew", textParams: { orderNumber: "A-1", customerName: "Ravi", eventDate: "none" } };
    expect(notificationLine(translator("en"), "en", item)).toEqual({ title: "Stored title", message: "Stored message" });
  });

  it("hi: translated pair, typed names unchanged, date in hi-IN", () => {
    const line = notificationLine(translator("hi"), "hi", { ...STORED, textKey: "orderNew", textParams: { orderNumber: "A-1", customerName: "Ravi", eventDate: "2026-12-25" } });
    const date = new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date("2026-12-25T00:00:00Z"));
    expect(line.title).toBe("नया ऑर्डर");
    expect(line.message).toContain("Ravi");
    expect(line.message).toContain("A-1");
    expect(line.message).toContain(date);
    expect(line.message).not.toContain("none");
  });

  it("hi: absent optional parts take the none branch", () => {
    const line = notificationLine(translator("hi"), "hi", { ...STORED, textKey: "orderNew", textParams: { orderNumber: "none", customerName: "Ravi", eventDate: "none" } });
    expect(line.message).toBe("Ravi की ओर से एक ऑर्डर।");
  });

  it("hi: an old row (no key) and an unknown key show the stored English", () => {
    expect(notificationLine(translator("hi"), "hi", STORED)).toEqual(STORED);
    expect(notificationLine(translator("hi"), "hi", { ...STORED, textKey: null, textParams: null })).toEqual(STORED);
    expect(notificationLine(translator("hi"), "hi", { ...STORED, textKey: "renamedLater", textParams: { a: 1 } })).toEqual(STORED);
  });

  it.each(["ta", "ml"])("%s: trialEnding plural for 1 and 3 days", (locale) => {
    const t = translator(locale);
    const one = notificationLine(t, locale, { title: "x", message: "y", textKey: "trialEnding", textParams: { days: 1 } });
    const three = notificationLine(t, locale, { title: "x", message: "y", textKey: "trialEnding", textParams: { days: 3 } });
    expect(one.title).toContain("1");
    expect(three.title).toContain("3");
    expect(one.title).not.toBe("x");
  });

  it("hi: null params, a missing argument or a malformed date show the stored text, never ICU source", () => {
    const t = translator("hi");
    const ok = { orderNumber: "A-1", customerName: "Ravi", eventDate: "none" };
    expect(notificationLine(t, "hi", { ...STORED, textKey: "orderNew", textParams: null })).toEqual(STORED);
    const missing = { orderNumber: "A-1", eventDate: "none" };
    expect(notificationLine(t, "hi", { ...STORED, textKey: "orderNew", textParams: missing })).toEqual(STORED);
    for (const bad of ["20-12-2031", "x"]) {
      expect(notificationLine(t, "hi", { ...STORED, textKey: "orderNew", textParams: { ...ok, eventDate: bad } })).toEqual(STORED);
    }
  });
});

describe("displayParams (the one copy the web text, pushes and the app share)", () => {
  it("hi: date in hi-IN, duty code as the Hindi duty word, none and an unknown duty kept as they are", () => {
    const t = translator("hi");
    const date = new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date("2026-12-25T00:00:00Z"));
    expect(displayParams(t, "hi", { eventDate: "2026-12-25", dueDate: "none", duty: "KITCHEN", customerName: "Ravi" })).toEqual({ eventDate: date, dueDate: "none", duty: t("notifications.duty.KITCHEN"), customerName: "Ravi" });
    expect(t("notifications.duty.KITCHEN")).not.toBe("Kitchen");
    expect(displayParams(t, "hi", { duty: "OTHER_DUTY" })).toEqual({ duty: "OTHER_DUTY" });
  });

  it("en: dates as 25 Dec 2026, duty as its English word", () => {
    expect(displayParams(translator("en"), "en", { eventDate: "2026-12-25", duty: "EVENT_MANAGER" })).toEqual({ eventDate: "25 Dec 2026", duty: "Event Manager" });
  });
});
