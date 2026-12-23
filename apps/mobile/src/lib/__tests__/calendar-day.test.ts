import { calendarDay } from "../dates";

// Stands in for use-intl's format.dateTime (jest can't load its ESM build): the provider's zone, overridden by the call's options.
const formatter = (timeZone: string) => ({ dateTime: (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone, ...o }).format(d) });

describe("a calendar day in the app (W3 decision 4)", () => {
  it("prints the web's \"21 Dec 2026\", not \"Mon, 21 Dec, 2026\"", () => {
    expect(calendarDay(formatter("Asia/Kolkata"), "2026-12-21T00:00:00.000Z")).toBe("21 Dec 2026");
  });
  it("never moves a day, whatever the zone (stored as UTC midnight)", () => {
    expect(calendarDay(formatter("America/New_York"), "2026-12-21T00:00:00.000Z")).toBe("21 Dec 2026");
  });
});
