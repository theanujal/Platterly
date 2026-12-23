import { describe, it, expect } from "vitest";
import { timeZoneOptions } from "@/lib/time/time-zone-options";

const OLD_TEN = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Asia/Colombo", "Asia/Kathmandu", "Asia/Dhaka", "Europe/London", "America/New_York", "America/Los_Angeles", "Australia/Sydney"];
const values = (countryCode: string, current?: string) => timeZoneOptions(countryCode, current).map((o) => o.value);

describe("time zone choices (W3 Task 4)", () => {
  it("starts an India kitchen with the same ten choices, in the same order", () => {
    expect(timeZoneOptions("IN")[0]).toEqual({ value: "Asia/Kolkata", label: "India (IST, UTC+5:30)" });
    expect(values("IN").slice(0, 10)).toEqual(OLD_TEN);
  });

  it("puts the kitchen's own country first and drops nothing", () => {
    const canada = values("CA");
    expect(canada.slice(0, 7)).toEqual(["America/Toronto", "America/Vancouver", "America/Edmonton", "America/Winnipeg", "America/Halifax", "America/St_Johns", "America/Regina"]);
    expect(canada).toContain("America/Chicago");
    expect(canada).toEqual(expect.arrayContaining(OLD_TEN));
  });

  it("adds a saved zone no list has, and never repeats one", () => {
    expect(values("IN", "Asia/Tokyo").at(-1)).toBe("Asia/Tokyo");
    for (const code of ["IN", "US", "GB", "CA", "AU"]) {
      const list = values(code, "Asia/Dubai");
      expect(new Set(list).size, code).toBe(list.length);
    }
  });

  it("labels a new zone with its city and UTC offset, and keeps the old labels", () => {
    const label = (zone: string) => timeZoneOptions("US", zone).find((o) => o.value === zone)?.label;
    expect(label("America/Phoenix")).toBe("Phoenix (UTC-7)"); // no summer time, so the same all year
    expect(label("Australia/Darwin")).toBe("Darwin (UTC+9:30)");
    expect(label("Africa/Abidjan")).toBe("Abidjan (UTC+0)");
    expect(label("America/St_Johns")).toMatch(/^St Johns \(UTC-[23]:30\)$/);
    expect(label("America/New_York")).toBe("New York (ET)");
  });
});
