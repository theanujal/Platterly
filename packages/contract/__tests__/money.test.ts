import { describe, expect, it } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { CURRENCIES, currencyOf, currencySymbol, isCurrency, kitchenMoney, money, moneyFor, moneyPdf, number } from "@platterly/contract/money";

// W4 Task 1. The India strings were printed from today's helpers (invoice-format.ts inr / inrUpTo2 / inrPdf and order-card.ts formatAmount) on
// 2026-12-23 and pasted here, because Task 4 deletes those helpers. India must keep printing exactly these.
const AMOUNTS = [0, 7.5, 999, 60000, 121558.14, 1234567.891, -500.5];

describe("money: India prints exactly as today", () => {
  it("exact (inr)", () => {
    expect(AMOUNTS.map((n) => money(n, "INR", "en-IN"))).toEqual(["₹0.00", "₹7.50", "₹999.00", "₹60,000.00", "₹1,21,558.14", "₹12,34,567.89", "₹-500.50"]);
  });
  it("upTo2 (inrUpTo2)", () => {
    expect(AMOUNTS.map((n) => money(n, "INR", "en-IN", "upTo2"))).toEqual(["₹0", "₹7.5", "₹999", "₹60,000", "₹1,21,558.14", "₹12,34,567.89", "₹-500.5"]);
  });
  it("auto (order-card formatAmount, positive amounts)", () => {
    expect(AMOUNTS.slice(0, 6).map((n) => money(n, "INR", "en-IN", "auto"))).toEqual(["₹0", "₹7.50", "₹999", "₹60,000", "₹1,21,558.14", "₹12,34,567.89"]);
  });
  it("whole", () => {
    expect(money(60000.4, "INR", "en-IN", "whole")).toBe("₹60,000");
  });
  it("PDF (inrPdf): Rs. because the standard PDF font has no rupee glyph", () => {
    expect(AMOUNTS.map((n) => moneyPdf(n, "INR", "en-IN"))).toEqual(["Rs. 0.00", "Rs. 7.50", "Rs. 999.00", "Rs. 60,000.00", "Rs. 1,21,558.14", "Rs. 12,34,567.89", "Rs. -500.50"]);
  });
});

describe("money: the other four currencies", () => {
  it("print the kitchen's symbol and its country's grouping", () => {
    expect(money(1234567.891, "USD", "en-US")).toBe("$1,234,567.89");
    expect(money(1234567.891, "GBP", "en-GB")).toBe("£1,234,567.89");
    expect(money(1234567.891, "CAD", "en-CA")).toBe("$1,234,567.89");
    expect(money(1234567.891, "AUD", "en-AU")).toBe("$1,234,567.89");
  });
  it("put a minus before the symbol outside India (decision 6)", () => {
    expect(money(-500.5, "USD", "en-US")).toBe("-$500.50");
    expect(money(-500.5, "GBP", "en-GB", "upTo2")).toBe("-£500.5");
    expect(moneyPdf(-5, "AUD", "en-AU")).toBe("-$5.00");
  });
  it("PDFs print $ and £ as they are", () => {
    expect(moneyPdf(12, "GBP", "en-GB")).toBe("£12.00");
    expect(moneyPdf(1200, "USD", "en-US")).toBe("$1,200.00");
  });
});

describe("money: amounts as Prisma gives them", () => {
  it("a Decimal or a string prints like the number", () => {
    expect(money(new Prisma.Decimal("1234.5"), "INR", "en-IN")).toBe("₹1,234.50");
    expect(money("1234.5", "INR", "en-IN")).toBe("₹1,234.50");
    expect(moneyPdf(new Prisma.Decimal("1234.5"), "USD", "en-US")).toBe("$1,234.50");
  });
});

describe("currencies: the five fiat ones only, never crypto", () => {
  it("lists exactly INR, USD, GBP, CAD, AUD", () => {
    expect(CURRENCIES).toEqual(["INR", "USD", "GBP", "CAD", "AUD"]);
    expect(CURRENCIES.map(currencySymbol)).toEqual(["₹", "$", "£", "$", "$"]);
  });
  it("refuses crypto and unknown codes, and reads them as INR", () => {
    for (const code of ["BTC", "ETH", "USDT", "XRP", "EUR", "inr", "", null, undefined, 42]) expect(isCurrency(code)).toBe(false);
    expect(currencyOf("BTC")).toBe("INR");
    expect(currencyOf(null)).toBe("INR");
    expect(currencyOf("GBP")).toBe("GBP");
  });
});

describe("kitchenMoney", () => {
  it("India: INR with Indian grouping in every language", () => {
    expect(kitchenMoney({ countryCode: "IN", currency: "INR" })).toEqual({ currency: "INR", locale: "en-IN" });
    expect(kitchenMoney({})).toEqual({ currency: "INR", locale: "en-IN" });
  });
  it("abroad: the kitchen's currency with its country's locale", () => {
    expect(kitchenMoney({ countryCode: "GB", currency: "GBP" })).toEqual({ currency: "GBP", locale: "en-GB" });
    expect(kitchenMoney({ countryCode: "US", currency: "USD" })).toEqual({ currency: "USD", locale: "en-US" });
  });
  it("a broken currency reads as INR, never throws", () => {
    expect(kitchenMoney({ countryCode: "US", currency: "BTC" }).currency).toBe("INR");
  });
});

describe("moneyFor (a document's own currency)", () => {
  it("formats a document in its currency's home style, whoever opens it", () => {
    expect(moneyFor("INR")).toEqual({ currency: "INR", locale: "en-IN" });
    expect(CURRENCIES.map((c) => moneyFor(c).locale)).toEqual(["en-IN", "en-US", "en-GB", "en-CA", "en-AU"]);
  });
});

describe("number (not money)", () => {
  it("groups the kitchen's way", () => {
    expect(number(125000, "en-IN")).toBe("1,25,000");
    expect(number(125000, "en-US")).toBe("125,000");
    expect(number(2.3456, "en-IN")).toBe("2.346");
    expect(number(2.3456, "en-IN", { max: 1 })).toBe("2.3");
    expect(number(2, "en-GB", { min: 2, max: 2 })).toBe("2.00");
  });
});
