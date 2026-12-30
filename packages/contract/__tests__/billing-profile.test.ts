import { describe, expect, it } from "vitest";
import type { Buyer } from "../src/billing";
import { checkBillingProfile, checkBuyer } from "../src/billing-profile";

const good: Buyer = { name: "Spice Route Caterers", addressLine1: "12 MG Road", addressLine2: null, city: "Pune", state: "Maharashtra", postalCode: "411001", country: null, gstin: null };

describe("billing profile checks", () => {
  it("a complete set of details has no problems, with or without a GSTIN", () => {
    expect(checkBuyer(good)).toEqual({});
    expect(checkBuyer({ ...good, gstin: "27AAPFU0939F1ZV" })).toEqual({});
  });

  it("names every missing or malformed field", () => {
    const errors = checkBuyer({ ...good, name: " ", addressLine1: null, city: "", state: null, postalCode: "4110", gstin: "NOT-A-GSTIN" });
    expect(Object.keys(errors).sort()).toEqual(["addressLine1", "city", "gstin", "name", "postalCode", "state"]);
  });

  it("a GSTIN is accepted in lower case, and a PIN code must be exactly six digits", () => {
    expect(checkBuyer({ ...good, gstin: "27aapfu0939f1zv" })).toEqual({});
    expect(checkBuyer({ ...good, postalCode: "4110011" }).postalCode).toBeDefined();
    expect(checkBuyer({ ...good, postalCode: "41100A" }).postalCode).toBeDefined();
  });

  it("with India named, or no country, the check is today's word for word", () => {
    const bad = { ...good, name: " ", addressLine1: null, city: "", state: null, postalCode: "4110", gstin: "NOT-A-GSTIN" };
    expect(checkBuyer(bad, "IN")).toEqual(checkBuyer(bad));
    expect(checkBuyer(bad)).toEqual({
      name: "Enter your business name.", addressLine1: "Enter the billing address.", city: "Enter the city.", state: "Enter the state.",
      postalCode: "Enter a 6-digit PIN code.", gstin: "Enter a valid 15-character GSTIN, or leave it blank.",
    });
    const profile = { ...good, contactName: "Asha", contactEmail: "asha@example.com", contactPhone: "98765 43210", country: "India" };
    expect(checkBillingProfile(profile)).toEqual({});
    expect(checkBillingProfile({ ...profile, contactPhone: "+1 212 555 0123" }).contactPhone).toBe("Enter a 10-digit mobile number.");
  });

  const us: Buyer = { name: "Lone Star Catering", addressLine1: "1 Main St", addressLine2: null, city: "Austin", state: "Texas", postalCode: "78701", country: "United States", gstin: null };

  it("a US buyer needs a ZIP code and one of the 50 states or DC", () => {
    expect(checkBuyer(us, "US")).toEqual({});
    expect(checkBuyer({ ...us, postalCode: "78701-1234" }, "US")).toEqual({});
    expect(checkBuyer({ ...us, state: "TX" }, "US")).toEqual({});
    expect(checkBuyer({ ...us, state: "District of Columbia" }, "US")).toEqual({});
    expect(checkBuyer({ ...us, postalCode: "7870" }, "US").postalCode).toBe("Enter a valid ZIP code.");
    expect(checkBuyer({ ...us, postalCode: "411001" }, "US").postalCode).toBe("Enter a valid ZIP code.");
    expect(checkBuyer({ ...us, state: "Maharashtra" }, "US").state).toBeDefined();
    expect(checkBuyer({ ...us, state: "" }, "US").state).toBeDefined();
  });

  it("each country has its own postcode, region and tax ID rules", () => {
    const gb: Buyer = { ...us, city: "Leeds", state: null, postalCode: "LS1 4AP", country: "United Kingdom" };
    expect(checkBuyer(gb, "GB")).toEqual({}); // the county is optional
    expect(checkBuyer({ ...gb, postalCode: "12345" }, "GB").postalCode).toBe("Enter a valid postcode.");
    const ca: Buyer = { ...us, city: "Ottawa", state: "ON", postalCode: "K1A 0B1", country: "Canada" };
    expect(checkBuyer(ca, "CA")).toEqual({});
    expect(checkBuyer({ ...ca, state: "Texas" }, "CA").state).toBeDefined();
    expect(checkBuyer({ ...ca, postalCode: "K1A 0B" }, "CA").postalCode).toBe("Enter a valid postal code.");
    const au: Buyer = { ...us, city: "Sydney", state: "New South Wales", postalCode: "2000", country: "Australia", gstin: "51 824 753 556" };
    expect(checkBuyer(au, "AU")).toEqual({});
    expect(checkBuyer({ ...au, gstin: "51 824 753 557" }, "AU").gstin).toBe("Enter a valid ABN, or leave it blank.");
  });

  it("the billing contact's phone is checked for the business's country", () => {
    const profile = { ...us, contactName: "Sam", contactEmail: "sam@example.com", contactPhone: "+1 (512) 555-0123" };
    expect(checkBillingProfile(profile, "US")).toEqual({});
    expect(checkBillingProfile({ ...profile, contactPhone: "512-555-0123" }, "US")).toEqual({});
    expect(checkBillingProfile({ ...profile, contactPhone: "+91 98765 43210" }, "US").contactPhone).toBe("Enter a valid phone number.");
    expect(checkBillingProfile({ ...profile, contactPhone: "+44 20 7946 0958" }, "GB").contactPhone).toBeUndefined();
    expect(checkBillingProfile({ ...profile, contactPhone: "0412 345 678" }, "AU").contactPhone).toBeUndefined();
    expect(checkBillingProfile({ ...profile, contactPhone: "12345" }, "AU").contactPhone).toBe("Enter a valid phone number.");
  });
});
