import { describe, it, expect } from "vitest";
import { DEFAULT_TIME_ZONE, dateOnly, instant, isValidTimeZone, sameDateOnly, todayStartInZone } from "@/lib/time/timezone";
import { formatEventWhen, getEventCountdown } from "@/modules/orders/order-card";

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);

describe("calendar days and instants (W3)", () => {
  const hm: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

  it("prints a calendar day as its own day in any server zone", () => {
    expect(dateOnly(new Date("2026-12-08T00:00:00Z"), "en-IN")).toBe("8 Dec 2026");
    expect(dateOnly("2026-12-08T00:00:00.000Z", "en-IN", { day: "numeric", month: "short" })).toBe("8 Dec");
  });

  it("prints an instant in the kitchen's zone, and in India for a broken zone", () => {
    const at = new Date("2026-12-22T15:16:00Z");
    expect(instant(at, "Asia/Kolkata", "en-IN", hm)).toBe("8:46 pm");
    expect(instant(at, "America/New_York", "en-IN", hm)).toBe("10:16 am");
    expect(instant(at, "Not/AZone", "en-IN", hm)).toBe("8:46 pm");
  });

  it("compares calendar days in UTC", () => {
    expect(sameDateOnly(new Date("2026-12-08T00:00:00Z"), new Date("2026-12-08T00:00:00Z"))).toBe(true);
    expect(sameDateOnly(new Date("2026-12-08T00:00:00Z"), new Date("2026-12-09T00:00:00Z"))).toBe(false);
  });
});

describe("business time zone", () => {
  it("defaults to India", () => {
    expect(DEFAULT_TIME_ZONE).toBe("Asia/Kolkata");
  });

  it("accepts real zones and rejects junk", () => {
    expect(isValidTimeZone("Asia/Kolkata")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone(null)).toBe(false);
  });

  it("finds today's day in the zone, and falls back to India for an unknown zone", () => {
    const now = new Date("2026-10-11T19:00:00Z"); // 00:30 on the 12th in India, 15:00 on the 11th in New York
    expect(todayStartInZone(now).toISOString()).toBe("2026-10-12T00:00:00.000Z");
    expect(todayStartInZone(now, "America/New_York").toISOString()).toBe("2026-10-11T00:00:00.000Z");
    expect(todayStartInZone(now, "nonsense").toISOString()).toBe("2026-10-12T00:00:00.000Z");
  });

  it("Today / Tomorrow follow India's day, not UTC (the old 00:00-05:30 IST bug)", () => {
    const earlyMorningIst = new Date("2026-10-11T20:00:00Z"); // 01:30 on 12 Oct in India
    expect(formatEventWhen(day("2026-10-12"), day("2026-10-12"), earlyMorningIst)).toBe("Today");
    expect(formatEventWhen(day("2026-10-13"), day("2026-10-13"), earlyMorningIst)).toBe("Tomorrow");
    expect(getEventCountdown(day("2026-10-12"), day("2026-10-12"), "APPROVED", earlyMorningIst)?.label).toBe("Today");
  });

  it("uses the chosen zone when one is given", () => {
    const now = new Date("2026-10-11T20:00:00Z"); // still the 11th in New York
    expect(formatEventWhen(day("2026-10-12"), day("2026-10-12"), now, "America/New_York")).toBe("Tomorrow");
  });
});
