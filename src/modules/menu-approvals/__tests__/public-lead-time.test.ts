import { describe, it, expect } from "vitest";
import { earliestPublicEventDate } from "@/modules/menu-approvals/public-lead-time";

const IST = "Asia/Kolkata";

describe("earliestPublicEventDate", () => {
  it("is two calendar days after the kitchen's own day, across month and year ends", () => {
    expect(earliestPublicEventDate(IST, new Date("2026-09-26T19:00:00Z"))).toBe("2026-09-29"); // 00:30 on 27 Sep in India
    expect(earliestPublicEventDate(IST, new Date("2026-09-27T18:29:00Z"))).toBe("2026-09-29"); // 23:59 on 27 Sep in India
    expect(earliestPublicEventDate(IST, new Date("2026-09-29T04:30:00Z"))).toBe("2026-10-01");
    expect(earliestPublicEventDate(IST, new Date("2026-12-30T04:30:00Z"))).toBe("2027-01-01");
  });

  it("counts from the given zone's day, not the server's (#159)", () => {
    // 22:00 on 26 Sep in New York is already 27 Sep in India.
    expect(earliestPublicEventDate("America/New_York", new Date("2026-09-27T02:00:00Z"))).toBe("2026-09-28");
  });
});
