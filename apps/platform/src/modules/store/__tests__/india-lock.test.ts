import { describe, expect, it } from "vitest";
import { inr as accountInr } from "@/components/account/billing-shared";
import { inr as storeInr, longDate } from "../format";

// Worldwide step 0: the Platform's rupee and date formatters (Store prices, account billing), locked exactly as they print today. The worldwide money
// helper must reproduce these for India. (billing-shared's `day` follows the browser's own zone, so it is a step 3 item, not locked here.)
const AMOUNTS = [0, 7.5, 999, 60000, 121558.14, 1234567.891];

describe("India lock: Platform money and date formatters", () => {
  it("print exactly today's output", () => {
    expect({ store: AMOUNTS.map(storeInr), account: AMOUNTS.map(accountInr), longDate: ["2027-04-18", "2026-12-31", ""].map(longDate) }).toMatchSnapshot();
  });
});
