import { overlay, type Tree } from "../../../../../packages/messages/index";
import en from "../../../../../packages/messages/en.json";
import hi from "../../../../../packages/messages/hi.json";
import { serverLabels } from "../server-labels";

// jest-expo does not transform use-intl (ESM), so the test hands in the two calls serverLabels uses: t / t.has over the catalog, and dateTime.
const labelsIn = (locale: "en" | "hi", timeZone = "Asia/Kolkata") => {
  const messages = overlay(en as Tree, locale === "hi" ? (hi as Tree) : {});
  const find = (key: string) => key.split(".").reduce<Tree | string | undefined>((node, part) => (typeof node === "object" ? node[part] : undefined), messages);
  const t = Object.assign((key: string) => String(find(key)), { has: (key: string) => typeof find(key) === "string" });
  const format = { dateTime: (date: Date, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(`${locale}-IN`, { timeZone, ...options }).format(date) };
  return serverLabels(t, format, `${locale}-IN`);
};

describe("labels the server sends as codes, in the person's language", () => {
  it("English is the server's English, word for word", () => {
    const l = labelsIn("en");
    expect(l.meal("HITEA", "x")).toBe("Hi-Tea");
    expect(l.expenseCategory("LICENCES_FEES", "x")).toBe("Licences & fees");
    expect(l.receivableBucket("late1to30", "x")).toBe("1–30 days late");
    expect(l.payableBucket("ageOver90", "x")).toBe("Over 90 days");
    expect(l.visitSource(null, "x")).toBe("Before tracking");
    expect(l.visitSource("QR", "x")).toBe("QR code");
    expect(l.visitDevice("DESKTOP", "x")).toBe("Computer");
    expect(l.orderChannel("TEAM", "x")).toBe("Created by your team");
    expect(l.unknownWebsite()).toBe("Unknown website");
    expect(l.month("2026-12", "Dec 2026")).toBe("Dec 2026");
  });
  it("Hindi shows the Hindi drafts", () => {
    const l = labelsIn("hi");
    expect(l.meal("LUNCH", "x")).toBe((hi as Tree & { mealType: Record<string, string> }).mealType.LUNCH);
    expect(l.expenseCategory("RENT", "x")).toBe("किराया");
    expect(l.receivableBucket("notDue", "x")).toBe("अभी देय नहीं");
    expect(l.visitSource(null, "x")).toBe("ट्रैकिंग से पहले");
    expect(l.visitDevice("MOBILE", "x")).toBe("फ़ोन");
    expect(l.month("2026-12", "x")).not.toContain("Dec");
  });
  it("a code the app doesn't know yet shows the server's own label, never a raw key", () => {
    const l = labelsIn("hi");
    expect(l.expenseCategory("NEW_THING", "New thing")).toBe("New thing");
    expect(l.visitSource("NEW_SOURCE", "Somewhere")).toBe("Somewhere");
    expect(l.month("not-a-month", "Fallback")).toBe("Fallback");
  });
  it("English keeps the server's month text even where the phone's Intl spells it differently (older Android: Sep, the server: Sept)", () => {
    const t = Object.assign((key: string) => key, { has: () => false });
    const phone = { dateTime: () => "Sep 2026" };
    expect(serverLabels(t, phone, "en").month("2026-09", "Sept 2026")).toBe("Sept 2026");
    expect(serverLabels(t, phone, "hi").month("2026-09", "Sept 2026")).toBe("Sep 2026");
  });
  it("a month stays that month on a phone west of India", () => {
    expect(labelsIn("hi", "America/Los_Angeles").month("2026-12", "x")).toBe(labelsIn("hi").month("2026-12", "x"));
    expect(labelsIn("hi", "America/Los_Angeles").month("2026-12", "x")).toContain("दिस");
  });
});
