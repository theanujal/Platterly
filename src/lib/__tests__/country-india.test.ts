import { describe, expect, it } from "vitest";
import { countryOf } from "@platterly/contract";
import { TREE_NUTS } from "@platterly/contract/allergens";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";
import { COUNTRIES, INDIA_STATES } from "@/lib/india-states";
import { normalizePhone } from "@/lib/phone";

// The contract's India entry must say what live India does today (worldwide W1).
describe("India entry equals today's constants", () => {
  const india = countryOf("IN");

  it("zone, states, name and phone code", () => {
    expect(india.timeZones).toEqual([DEFAULT_TIME_ZONE]);
    expect(india.regions.list.map((r) => r.name)).toEqual(INDIA_STATES);
    expect(india.name).toBe(COUNTRIES[0]);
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
});
