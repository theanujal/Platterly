import { today } from "../dates";

describe("today in the kitchen's zone", () => {
  afterEach(() => jest.useRealTimers());
  it("gives the kitchen's day, not the phone's: 20:00 UTC on 23 Dec is 24 Dec in India, 23 Dec in New York", () => {
    jest.useFakeTimers().setSystemTime(new Date("2026-12-23T20:00:00Z"));
    expect(today("Asia/Kolkata")).toBe("2026-12-24");
    expect(today("America/New_York")).toBe("2026-12-23");
    expect(today()).toBe("2026-12-24");
  });
});
