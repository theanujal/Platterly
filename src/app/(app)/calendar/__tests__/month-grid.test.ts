import { countryOf } from "@platterly/contract/country";
import { describe, expect, it } from "vitest";
import { monthGrid } from "../_lib";

describe("monthGrid follows the country's first day of the week (W7 Task 6)", () => {
  it("starts on Sunday by default, as before", () => {
    const cells = monthGrid("2027-02");
    expect(cells[0]).toBe("2027-01-31");
    expect(cells).toHaveLength(42);
  });

  it("starts on Monday when asked", () => {
    expect(monthGrid("2027-02", 1)[0]).toBe("2027-02-01");
    // 1 November 2026 is a Sunday: the Monday-first grid opens on the Monday before.
    expect(monthGrid("2026-11", 1)[0]).toBe("2026-10-26");
    expect(monthGrid("2026-11", 1)).toContain("2026-11-30");
  });

  it("India and the US start on Sunday, the UK and Australia on Monday", () => {
    expect(monthGrid("2027-02", countryOf("IN").weekStartsOn)[0]).toBe("2027-01-31");
    expect(monthGrid("2027-02", countryOf("US").weekStartsOn)[0]).toBe("2027-01-31");
    expect(monthGrid("2027-02", countryOf("GB").weekStartsOn)[0]).toBe("2027-02-01");
    expect(monthGrid("2027-02", countryOf("AU").weekStartsOn)[0]).toBe("2027-02-01");
  });
});
