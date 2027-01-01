// W9 Task 6: Ops prints each payment in its own currency; rupees (no currency) exactly as before.
import { describe, expect, it } from "vitest";
import { money } from "../ui";

describe("Ops money()", () => {
  it("rupees stay as they were, with or without INR", () => {
    expect(money(354000.5)).toBe("₹3,54,000.50");
    expect(money("1180", "INR")).toBe("₹1,180.00");
    expect(money(1180, null)).toBe("₹1,180.00");
  });
  it("prints a payment abroad in its own currency", () => {
    expect([money(290, "USD"), money(1234.5, "GBP"), money(395, "CAD"), money(450, "AUD")]).toStrictEqual(["$290.00", "£1,234.50", "$395.00", "$450.00"]);
  });
});
