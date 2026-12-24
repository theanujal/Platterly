import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SalesView } from "../report-views";
import type { SalesReport } from "@/modules/reports/report-math";

const sales: SalesReport = { revenue: 12500000, orders: 125000, averageOrderValue: 100, confirmedOrders: 1, confirmedOrderValue: 100, enquiries: 4, converted: 2, conversionRate: 50, quotationsSent: 3, quotationValue: 90, acceptedQuotationValue: 40, revenueByMonth: [] };
const html = (currency: "INR" | "USD", locale: string) => renderToStaticMarkup(createElement(SalesView, { sales, km: { currency, locale } }));

describe("report views print the kitchen's money (W4 Task 7)", () => {
  it("India reads as before", () => {
    expect(html("INR", "en-IN")).toContain("₹1,25,00,000.00");
    expect(html("INR", "en-IN")).toContain("1,25,000");
  });
  it("a US kitchen reads dollars and thousands grouping", () => {
    expect(html("USD", "en-US")).toContain("$12,500,000.00");
    expect(html("USD", "en-US")).toContain("125,000");
    expect(html("USD", "en-US")).not.toContain("₹");
  });
});
