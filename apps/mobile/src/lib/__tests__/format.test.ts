import { formatMoney, kitchenMoney } from "../money";

describe("the kitchen's money (W4 Task 8)", () => {
  it("prints India as before, also when /me says nothing", () => {
    for (const me of [{ organization: { countryCode: "IN", currency: "INR" } }, { organization: {} }, undefined]) {
      expect(formatMoney(kitchenMoney(me), 125000)).toBe("₹1,25,000.00");
    }
  });

  it("prints a UK kitchen in pounds, grouped by thousands", () => {
    const km = kitchenMoney({ organization: { countryCode: "GB", currency: "GBP" } });
    expect(formatMoney(km, 125000)).toBe("£125,000.00");
    expect(km.symbol).toBe("£");
  });

  it("prints whole amounts where the screen asks for them", () => {
    expect(formatMoney(kitchenMoney({ organization: { countryCode: "US", currency: "USD" } }), 1250.4, 0)).toBe("$1,250");
  });

  it("reads an unknown or crypto currency as rupees", () => {
    expect(kitchenMoney({ organization: { countryCode: "US", currency: "BTC" } }).currency).toBe("INR");
  });
});
