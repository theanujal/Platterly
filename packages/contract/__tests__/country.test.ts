import { describe, expect, it } from "vitest";
import { COUNTRIES_BY_CODE, COUNTRY_CODES, checkAddressAbroad, checkBuyer, checkPostcode, checkTaxId, countryOf, formatAddress, isCountryCode, usesWhatsApp, type CountryCode } from "../index";

const all = COUNTRY_CODES.map((code) => COUNTRIES_BY_CODE[code]);

describe("country file", () => {
  it("Platterly's WhatsApps go to India, the UK and Australia; not the US or Canada (Sharath, 2026-12-31)", () => {
    expect(COUNTRY_CODES.filter((code) => usesWhatsApp(code))).toEqual(["IN", "GB", "AU"]);
    expect(usesWhatsApp(null)).toBe(true);
    expect(usesWhatsApp("UK")).toBe(true);
  });

  it("has one entry per code, keyed by its own code", () => {
    expect(Object.keys(COUNTRIES_BY_CODE)).toEqual([...COUNTRY_CODES]);
    for (const code of COUNTRY_CODES) expect(COUNTRIES_BY_CODE[code].code).toBe(code);
  });

  it("uses currencies, locales and zones that Intl knows", () => {
    const currencies = Intl.supportedValuesOf("currency");
    for (const c of all) {
      expect(currencies, c.code).toContain(c.currency);
      expect(() => new Intl.NumberFormat(c.locale, { style: "currency", currency: c.currency })).not.toThrow();
      for (const timeZone of c.timeZones) expect(() => new Intl.DateTimeFormat("en", { timeZone }), timeZone).not.toThrow();
      expect(new Set(c.timeZones).size, c.code).toBe(c.timeZones.length);
    }
  });

  it("phone codes are E.164 country codes", () => {
    for (const c of all) expect(c.phoneCode, c.code).toMatch(/^\+[1-9]\d{0,2}$/);
  });

  it("region lists are complete and unique", () => {
    const lengths = Object.fromEntries(all.map((c) => [c.code, c.regions.list.length]));
    expect(lengths).toEqual({ IN: 36, US: 51, GB: 0, CA: 13, AU: 8 });
    for (const c of all) {
      const names = c.regions.list.map((r) => r.name);
      expect(new Set(names).size, c.code).toBe(names.length);
      const codes = c.regions.list.flatMap((r) => (r.code ? [r.code] : []));
      expect(new Set(codes).size, c.code).toBe(codes.length);
    }
    for (const code of ["US", "CA", "AU"] as const) for (const r of COUNTRIES_BY_CODE[code].regions.list) expect(r.code, `${code} ${r.name}`).toBeTruthy();
    for (const r of COUNTRIES_BY_CODE.IN.regions.list) expect(r.code, r.name).toBeUndefined();
    expect(COUNTRIES_BY_CODE.GB.regions.required).toBe(false);
  });

  it("Canada names its tax lines by province", () => {
    const ca = COUNTRIES_BY_CODE.CA;
    const byRegion = ca.tax.regionLineNames ?? {};
    expect(Object.keys(byRegion).sort()).toEqual(ca.regions.list.map((r) => r.code).sort());
    expect(byRegion.ON).toEqual(["HST"]);
    expect(byRegion.QC).toEqual(["GST", "QST"]);
    expect(byRegion.MB).toEqual(["GST", "RST"]);
    expect(byRegion.AB).toEqual(["GST"]);
    for (const [region, names] of Object.entries(byRegion)) expect(names.length, region).toBeLessThanOrEqual(ca.tax.maxLines);
  });

  it("US and Canada print on Letter, the rest on A4", () => {
    expect(Object.fromEntries(all.map((c) => [c.code, c.paper]))).toEqual({ IN: "a4", US: "letter", GB: "a4", CA: "letter", AU: "a4" });
  });

  it("countryOf finds a code however it is typed", () => {
    expect(countryOf(" us ").code).toBe("US");
    expect(countryOf("gb").code).toBe("GB");
    expect(countryOf("UK").code).toBe("GB");
    for (const junk of [null, undefined, "", "XX"]) expect(countryOf(junk).code, String(junk)).toBe("IN");
  });

  it("isCountryCode", () => {
    for (const code of ["IN", "US", "GB", "CA", "AU"]) expect(isCountryCode(code)).toBe(true);
    for (const v of ["UK", "in", 1, null]) expect(isCountryCode(v), String(v)).toBe(false);
  });
});

describe("checkTaxId", () => {
  it("accepts a blank value everywhere", () => {
    for (const code of COUNTRY_CODES) for (const v of ["", "  "]) expect(checkTaxId(code, v), code).toBe(true);
  });

  it("India uses the GSTIN pattern checkBuyer uses", () => {
    expect(checkTaxId("IN", "29ABCDE1234F1Z5")).toBe(true);
    expect(checkTaxId("IN", " 29abcde1234f1z5 ")).toBe(true);
    expect(checkTaxId("IN", "29ABCDE1234F1X5")).toBe(false);
    const buyer = { name: "A", addressLine1: "B", addressLine2: null, city: "C", state: "D", postalCode: "560001", country: "India" };
    for (const gstin of ["29ABCDE1234F1Z5", " 29abcde1234f1z5 ", "29ABCDE1234F1X5", "29ABCDE 1234F1Z5"]) {
      expect(checkTaxId("IN", gstin), gstin).toBe(!checkBuyer({ ...buyer, gstin }).gstin);
    }
  });

  it("UK VAT numbers pass the mod 97 check, old rule or 97-55", () => {
    expect(checkTaxId("GB", "GB 980 7806 84")).toBe(true); // python-stdnum's example, old rule
    expect(checkTaxId("GB", "123456782")).toBe(true); // old rule
    expect(checkTaxId("GB", "gb123456727")).toBe(true); // 97-55 rule
    expect(checkTaxId("GB", "GB 980 7806 84 001")).toBe(true); // branch
    expect(checkTaxId("GB", "GB 980 7806 85")).toBe(false);
    expect(checkTaxId("GB", "98078068")).toBe(false);
    expect(checkTaxId("GB", "GD123")).toBe(false);
  });

  it("Canadian business numbers pass the Luhn check", () => {
    expect(checkTaxId("CA", "12302 6635")).toBe(true);
    expect(checkTaxId("CA", "123026635RT0001")).toBe(true);
    expect(checkTaxId("CA", "123026635 rt 0001")).toBe(true);
    expect(checkTaxId("CA", "123026636")).toBe(false);
    expect(checkTaxId("CA", "123026635RX0001")).toBe(false);
  });

  it("ABNs pass the ATO check", () => {
    expect(checkTaxId("AU", "51 824 753 556")).toBe(true);
    expect(checkTaxId("AU", "51 824 753 557")).toBe(false);
    expect(checkTaxId("AU", "5182475355")).toBe(false);
  });

  it("US accepts any short permit or EIN", () => {
    expect(checkTaxId("US", "12-3456789")).toBe(true);
    expect(checkTaxId("US", "SR GEA 123-456")).toBe(true);
    expect(checkTaxId("US", "A".repeat(31))).toBe(false);
    expect(checkTaxId("US", "12/34")).toBe(false);
  });
});

describe("postcodes, addresses and week start (W7)", () => {
  it("checks each country's postcode format; blank is fine", () => {
    const cases: [CountryCode, string, boolean][] = [
      ["IN", "560001", true], ["IN", "56001", false],
      ["US", "94105", true], ["US", "94105-1234", true], ["US", "9410", false],
      ["GB", "SW1A 1AA", true], ["GB", "sw1a1aa", true], ["GB", "12345", false],
      ["CA", "K1A 0B1", true], ["CA", "K1A 0B", false],
      ["AU", "2000", true], ["AU", "200", false],
    ];
    for (const [code, value, want] of cases) expect([code, value, checkPostcode(code, value)]).toEqual([code, value, want]);
    for (const code of COUNTRY_CODES) expect(checkPostcode(code, "  ")).toBe(true);
  });

  it("prints an address the country's way, empty parts dropped", () => {
    expect(formatAddress("US", { line1: "1 Main St", city: "Austin", region: "TX", postcode: "78701" })).toEqual(["1 Main St", "Austin, TX 78701"]);
    expect(formatAddress("GB", { line1: "10 High St", city: "Leeds", postcode: "LS1 4AP" })).toEqual(["10 High St", "Leeds", "LS1 4AP"]);
    expect(formatAddress("CA", { line1: "111 Wellington St", city: "Ottawa", region: "ON", postcode: "K1A 0B1" })).toEqual(["111 Wellington St", "Ottawa ON K1A 0B1"]);
    expect(formatAddress("AU", { line1: "1 George St", line2: "Level 2", city: "Sydney", region: "NSW", postcode: "2000" })).toEqual(["1 George St", "Level 2", "SYDNEY NSW 2000"]);
    expect(formatAddress("US", { line1: " ", city: null })).toEqual([]);
  });

  it("starts the week on Monday in the UK and Australia, Sunday elsewhere", () => {
    expect(Object.fromEntries(all.map((c) => [c.code, c.weekStartsOn]))).toEqual({ IN: 0, US: 0, GB: 1, CA: 0, AU: 1 });
  });

  it("checks a typed region and postcode abroad; India's forms stay free text", () => {
    expect(checkAddressAbroad("IN", { region: "Atlantis", postcode: "1" })).toBeNull();
    expect(checkAddressAbroad("US", { region: "Texas", postcode: "78701" })).toBeNull();
    expect(checkAddressAbroad("US", { region: "tx", postcode: "" })).toBeNull();
    expect(checkAddressAbroad("US", {})).toBeNull();
    expect(checkAddressAbroad("US", { region: "Ontario" })).toBe("Choose the state from the list.");
    expect(checkAddressAbroad("US", { postcode: "411001" })).toBe("Enter a valid ZIP code.");
    expect(checkAddressAbroad("CA", { region: "Texas" })).toBe("Choose the province or territory from the list.");
    expect(checkAddressAbroad("CA", { postcode: "K1A 0B" })).toBe("Enter a valid postal code.");
    expect(checkAddressAbroad("GB", { region: "West Yorkshire", postcode: "LS1 4AP" })).toBeNull(); // no county list
    expect(checkAddressAbroad("AU", { region: "NSW", postcode: "200" })).toBe("Enter a valid postcode.");
  });
});
