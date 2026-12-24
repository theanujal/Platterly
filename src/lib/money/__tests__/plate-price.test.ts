import { describe, expect, it } from "vitest";
import { countryOf } from "@platterly/contract";
import { kitchenMoney } from "@platterly/contract/money";
import { platePrice } from "@/lib/money/plate-price";

// Worldwide W6, Task 4: where shown prices must include the tax, the full price comes first and the price without tax is the detail.
const at = (code: "IN" | "US" | "GB" | "AU", currency: string) => [countryOf(code), kitchenMoney({ countryCode: code, currency })] as const;

describe("platePrice", () => {
  it("shows the full price first in the UK, Australia and India", () => {
    expect(platePrice(10, [{ name: "VAT", rate: 20 }], ...at("GB", "GBP"))).toEqual({ main: "£12.00 with VAT", detail: "£10.00 + VAT" });
    expect(platePrice(10, [{ name: "GST", rate: 10 }], ...at("AU", "AUD"))).toEqual({ main: "$11.00 with GST", detail: "$10.00 + GST" });
    expect(platePrice(1000, [{ name: "CGST", rate: 2.5 }, { name: "SGST", rate: 2.5 }], ...at("IN", "INR"))).toEqual({ main: "₹1,050.00 with GST", detail: "₹1,000.00 + GST" });
  });

  it("shows the price without tax in the US", () => {
    expect(platePrice(10, [{ name: "Sales tax", rate: 8.25 }], ...at("US", "USD"))).toEqual({ main: "$10.00 + tax", detail: null });
  });

  it("is today's text without a tax to add", () => {
    expect(platePrice(1000, [], ...at("IN", "INR"))).toEqual({ main: "₹1,000.00", detail: null });
    expect(platePrice(10, [{ name: "VAT", rate: 0 }], ...at("GB", "GBP"))).toEqual({ main: "£10.00", detail: null });
    expect(platePrice(0, [{ name: "Sales tax", rate: 8.25 }], ...at("US", "USD"))).toEqual({ main: "$0.00", detail: null });
  });
});
