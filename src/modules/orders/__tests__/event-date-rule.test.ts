import { describe, it, expect } from "vitest";
import { isBackdated } from "@/modules/orders/event-date-rule";

const IST = "Asia/Kolkata";
const NOW = new Date("2026-09-27T04:00:00Z"); // 27 Sep 2026, 09:30 in India
const day = (d: number) => new Date(Date.UTC(2026, 8, d)); // event dates are stored as UTC midnight

describe("isBackdated", () => {
  it("lets the team book today and tomorrow", () => {
    expect(isBackdated(day(27), IST, undefined, NOW)).toBe(false);
    expect(isBackdated(day(28), IST, undefined, NOW)).toBe(false);
    expect(isBackdated(day(29), IST, undefined, NOW)).toBe(false);
  });

  it("refuses any day before today", () => {
    expect(isBackdated(day(26), IST, undefined, NOW)).toBe(true);
    expect(isBackdated(new Date(Date.UTC(2026, 0, 1)), IST, undefined, NOW)).toBe(true);
  });

  it("does not refuse an existing record's own past date, only a newly chosen one", () => {
    expect(isBackdated(day(20), IST, day(20), NOW)).toBe(false);
    expect(isBackdated(day(21), IST, day(20), NOW)).toBe(true);
  });

  it("takes today in the kitchen's time zone, not the server's (#159)", () => {
    // 00:30 on 27 Sep in India is still 26 Sep on a UTC server.
    const justAfterMidnight = new Date("2026-09-26T19:00:00Z");
    expect(isBackdated(day(26), IST, undefined, justAfterMidnight)).toBe(true);
    expect(isBackdated(day(27), IST, undefined, justAfterMidnight)).toBe(false);
    // 22:00 on 26 Sep in New York (already 27 Sep in India): that kitchen may still book the 26th.
    const newYorkEvening = new Date("2026-09-27T02:00:00Z");
    expect(isBackdated(day(26), "America/New_York", undefined, newYorkEvening)).toBe(false);
    expect(isBackdated(day(25), "America/New_York", undefined, newYorkEvening)).toBe(true);
  });
});
