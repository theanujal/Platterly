import { describe, expect, it } from "vitest";
import { dayAndTime, dayKey, longDay, zoneName } from "../time";

describe("Account and Store dates in the person's own zone (W3 Task 5)", () => {
  const lateEvening = "2027-01-08T20:00:00.000Z"; // 9 Jan, 1:30 am in India; 8 Jan, 3 pm in New York

  it("gives the day the person is on, whatever zone the server runs in", () => {
    expect(dayKey(lateEvening, "Asia/Kolkata")).toBe("2027-01-09");
    expect(dayKey(lateEvening, "America/New_York")).toBe("2027-01-08");
    expect(longDay(lateEvening, "Asia/Kolkata")).toBe("9 January 2027");
    expect(longDay(lateEvening, "America/New_York")).toBe("8 January 2027");
  });

  it("prints a moment as the day and the time, without seconds (#195)", () => {
    expect(dayAndTime(lateEvening, "Asia/Kolkata")).toBe("9 Jan 2027, 1:30 am");
    expect(dayAndTime(lateEvening, "America/New_York")).toBe("8 Jan 2027, 3:00 pm");
  });

  it("names the zone the way people there do, in winter and summer", () => {
    const winter = new Date("2026-12-22T15:16:00Z");
    const summer = new Date("2026-07-01T12:00:00Z");
    for (const zone of ["Asia/Kolkata", "Asia/Calcutta"]) expect(zoneName(winter, zone), zone).toBe("IST");
    expect(zoneName(winter, "America/New_York")).toBe("EST");
    expect(zoneName(summer, "America/New_York")).toBe("EDT");
    expect(zoneName(winter, "Europe/London")).toBe("GMT");
    expect(zoneName(summer, "Europe/London")).toBe("BST");
    expect(zoneName(winter, "Australia/Sydney")).toBe("AEDT");
    expect(zoneName(winter, "Asia/Tokyo")).toMatch(/^(JST|GMT\+9)$/);
  });
});
