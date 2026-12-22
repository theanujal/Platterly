import { describe, it, expect } from "vitest";
import { longDate, longDay } from "../invoice-format";

describe("longDate (#120) and longDay (W3)", () => {
  const moment = new Date("2026-11-30T19:30:00Z"); // 01:00 on 1 Dec in India, 14:30 on 30 Nov in New York
  const picked = new Date("2026-12-01T00:00:00Z"); // date-only, stored at UTC midnight

  it("prints a moment in the kitchen's date, and a picked date as that same day", () => {
    expect(longDay(moment, "Asia/Kolkata")).toBe("1 Dec 2026");
    expect(longDay(picked, "Asia/Kolkata")).toBe("1 Dec 2026");
    expect(longDay(moment, "America/New_York")).toBe("30 Nov 2026");
    expect(longDay(picked, "America/New_York")).toBe("1 Dec 2026");
  });

  it("longDate keeps India's day for a moment (#120) and the picked day as is, in any server zone", () => {
    expect(longDate(moment)).toBe("1 Dec 2026");
    expect(longDate(picked)).toBe("1 Dec 2026");
  });
});
