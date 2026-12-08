import { describe, expect, it } from "vitest";
import { parseProductBillingProfileRequest, type ProductBillingProfileRecord } from "@platterly/contract";
import { storeProfileFields } from "../product-billing-profiles";
import { billingComplete } from "../profile-ready";

// #169: the Store's Confirm payment form saves a product's missing billing details. What it sends must keep everything the form does not show.
const partial: ProductBillingProfileRecord = { businessPhone: "080 1234", linkedin: null, orderNumberPrefix: "SR", orderNumberNextValue: "41", orderNumberPadding: "4", productKey: "catering", version: 3, source: "product", updatedAt: "2026-12-08T10:00:00.000Z", name: "Spice Route", brandName: "Spice", contactName: null, contactEmail: null, contactPhone: null, addressLine1: null, addressLine2: null, city: null, state: null, postalCode: null, country: null, gstin: null, description: "Weddings", website: "https://spice.example", instagram: null, facebook: null, logoUrl: "https://caterly.example/logo.png" };
const typed = { name: "Spice Route Caterers", addressLine1: "1 MG Road", addressLine2: "", city: "Pune", state: "Maharashtra", postalCode: "411001", gstin: "", contactName: "Asha", contactEmail: "a@example.com", contactPhone: "9876543210", logoUrl: "https://evil.example/x.png", orderNumberPrefix: "HACK" };

describe("storeProfileFields", () => {
  it("puts the typed details over the saved profile and keeps the rest", () => {
    const out = storeProfileFields(partial, typed);
    expect(out).toMatchObject({ name: "Spice Route Caterers", city: "Pune", contactPhone: "9876543210", country: "India" });
    // Fields the Store does not show stay as saved, even when the request sends them.
    expect(out).toMatchObject({ logoUrl: "https://caterly.example/logo.png", orderNumberPrefix: "SR", orderNumberNextValue: "41", brandName: "Spice", website: "https://spice.example", businessPhone: "080 1234" });
  });

  it("makes a request the Account's strict check accepts, and a complete profile", () => {
    const parsed = parseProductBillingProfileRequest({ baseVersion: 3, source: "account", fields: storeProfileFields(partial, typed) });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(billingComplete({ ...partial, ...parsed.value.fields! })).toBe(true);
  });

  it("works with no saved profile, and a missing contact is refused by the strict check", () => {
    const { contactEmail: _e, ...noEmail } = typed;
    void _e;
    const out = storeProfileFields(null, noEmail);
    expect(out).toMatchObject({ name: "Spice Route Caterers", logoUrl: null, contactEmail: null, country: "India" });
    expect(parseProductBillingProfileRequest({ baseVersion: null, source: "account", fields: out }).ok).toBe(false);
  });
});
