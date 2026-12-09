import { describe, it, expect } from "vitest";
import { dateOfValue, joinSlotTime, timeOfValue } from "../slot-time";

describe("logistics times on the event's date (#138)", () => {
  it("joins the event's date and a picked time into the datetime-local value the save already takes", () => {
    expect(joinSlotTime("2026-11-28", "10:00")).toBe("2026-11-28T10:00");
    expect(joinSlotTime("2026-11-28", "")).toBe("");
  });

  it("splits a saved value back into its time and its date", () => {
    expect(timeOfValue("2026-11-27T22:30")).toBe("22:30");
    expect(dateOfValue("2026-11-27T22:30")).toBe("2026-11-27");
    expect(timeOfValue("")).toBe("");
    expect(dateOfValue("")).toBe("");
  });
});
