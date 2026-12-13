import { notificationLine } from "../../../../../packages/messages/notification-line";

// jest-expo does not transform use-intl (ESM): a tiny fake t over a test-only hi fixture (no ICU needed for these two strings).
const HI: Record<string, string> = {
  "notifications.orderNew.title": "नया ऑर्डर",
  "notifications.orderNew.message": "{customerName} की ओर से ऑर्डर {orderNumber} ({eventDate} के लिए)",
};
const t = Object.assign(
  (key: string, params: Record<string, string | number> = {}) => String(HI[key]).replace(/\{(\w+)\}/g, (_, name) => String(params[name])),
  { has: (key: string) => key in HI },
);
const STORED = { title: "New order", message: "Order A-1 from Ravi." };

describe("notificationLine in the app", () => {
  it("an old server sends no textKey field at all: the stored English shows", () => {
    expect(notificationLine(t, "hi", STORED)).toEqual(STORED);
  });
  it("a textKey under hi shows the Hindi text, typed names kept, date in hi-IN", () => {
    const line = notificationLine(t, "hi", { ...STORED, textKey: "orderNew", textParams: { customerName: "Ravi", orderNumber: "A-1", eventDate: "2026-12-25" } });
    expect(line.title).toBe("नया ऑर्डर");
    expect(line.message).toContain("Ravi");
    expect(line.message).toContain("A-1");
    expect(line.message).toContain(new Intl.DateTimeFormat("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date("2026-12-25T00:00:00Z")));
  });
  it("English keeps the stored text even with a textKey", () => {
    expect(notificationLine(t, "en", { ...STORED, textKey: "orderNew", textParams: { customerName: "Ravi", orderNumber: "A-1", eventDate: "none" } })).toEqual(STORED);
  });
});

describe("the Notifications screen", () => {
  it("feeds notificationLine the bare app language, not use-intl's formatting locale (hi-IN)", () => {
    const src = require("fs").readFileSync("app/(tabs)/notifications.tsx", "utf8") as string;
    expect(src).toMatch(/useAppLocale\(\)/);
    expect(src).not.toMatch(/useLocale\b/);
  });
});
