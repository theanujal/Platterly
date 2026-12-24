import { formatMoney, kitchenMoney } from "../money";
import { orderMoney } from "../order-money";

const format = (countryCode: string, currency: string) => (value: number, digits?: number) => formatMoney(kitchenMoney({ organization: { countryCode, currency } }), value, digits);

describe("the order page's money (W6)", () => {
  it("has a row per tax, with cents", () => {
    const { show, tax } = orderMoney({ total: 1082.5, tax: [{ name: "Sales tax", rate: 8.25, amount: 82.5 }] }, format("US", "USD"));
    expect(tax).toEqual([{ label: "Sales tax 8.25%", value: "$82.50" }]);
    expect(show(1082.5)).toBe("$1,082.50");
  });

  it("prints an order without tax as before", () => {
    const { show, tax } = orderMoney({ total: 101000 }, format("IN", "INR"));
    expect(tax).toEqual([]);
    expect(show(101000)).toBe("₹1,01,000");
  });
});
