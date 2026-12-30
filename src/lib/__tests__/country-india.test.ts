import { describe, expect, it } from "vitest";
import { checkPostcode, countryOf, formatAddress } from "@platterly/contract";
import { TREE_NUTS } from "@platterly/contract/allergens";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import { normalizePhone } from "@/lib/phone";

// The contract's India entry must say what live India does today (worldwide W1).
// The states the billing forms offered before they read the country file (src/lib/india-states.ts, removed in W7 Task 5), frozen here.
const INDIA_STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];
describe("India entry equals today's constants", () => {
  const india = countryOf("IN");

  it("zone, states, name and phone code", () => {
    expect(india.timeZones).toEqual([DEFAULT_TIME_ZONE]);
    expect(india.regions.list.map((r) => r.name)).toEqual(INDIA_STATES);
    expect(india.name).toBe("India");
    expect(normalizePhone("9876543210")).toBe(`${india.phoneCode}9876543210`);
  });

  it("money, paper and GST names", () => {
    expect(india.currency).toBe("INR");
    expect(india.paper).toBe("a4"); // the 4 PDFs use jsPDF format "a4"
    expect(india.tax.name).toBe("GST");
    expect(india.tax.lineNames).toEqual(["CGST", "SGST", "IGST"]); // the labels invoice-pdf.ts prints
  });

  it("the allergens FSSAI names (W6b)", () => {
    expect(india.allergens.filter((a) => !(TREE_NUTS as readonly string[]).includes(a))).toEqual(["WHEAT", "RYE", "BARLEY", "OATS", "CRUSTACEAN", "MILK", "EGG", "FISH", "PEANUT", "TREE_NUT", "SOY", "SULPHITE"]);
  });

  it("week start, PIN code and the invoice address line (W7)", () => {
    expect(india.weekStartsOn).toBe(0); // the date picker and Calendar start on Sunday today
    expect(checkPostcode("IN", "560001")).toBe(true);
    expect(checkPostcode("IN", "5600011")).toBe(false);
    // Same parts, same order and the same ", " join as businessOnInvoice in src/modules/payments/tax-settings.ts.
    const a = { line1: "12 MG Road", line2: "", city: "Bengaluru", region: "Karnataka", postcode: "560001" };
    expect(formatAddress("IN", a)).toEqual([[a.line1, a.line2, a.city, a.region, a.postcode].filter(Boolean).join(", ")]);
    expect(formatAddress("IN", {})).toEqual([]);
  });
});
