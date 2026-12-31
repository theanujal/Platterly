/**
 * One entry per country Platterly serves (worldwide step W1). India's entry says what live India does today;
 * src/lib/__tests__/country-india.test.ts keeps the two equal. Nothing reads this file until W2 onward.
 * Values checked 2026-12-22 against the sources named above each block.
 */

import { GLUTEN_CEREALS, TREE_NUTS, type Allergen } from "./allergens";

/** GSTIN: 15 characters, state code, PAN, entity, Z, check. */
export const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;

export type CountryCode = "IN" | "US" | "GB" | "CA" | "AU";
export type Region = { name: string; code?: string };
export type ChatChannel = "WHATSAPP" | "SMS" | "CALL";

export type Country = {
  code: CountryCode;
  name: string;
  /** ISO 4217. */
  currency: string;
  /** BCP 47. */
  locale: string;
  phoneCode: string;
  /** The first zone is the default. */
  timeZones: readonly string[];
  measurementSystem: "METRIC" | "US_CUSTOMARY";
  /** jsPDF format names. */
  paper: "a4" | "letter";
  /** First day of a calendar week, as Date.getDay() counts (0 Sunday, 1 Monday). Kept here because Intl's week data is missing in Firefox. */
  weekStartsOn: 0 | 1;
  postcodeLabel: string;
  regions: { label: string; required: boolean; list: readonly Region[] };
  tax: {
    name: string;
    /** The names the tax form offers. */
    lineNames: readonly string[];
    maxLines: number;
    /** The country's usual default. */
    pricesIncludeTax: boolean;
    idLabel: string;
    /** By Region.code, where a region names its tax lines its own way (Canada). */
    regionLineNames?: Readonly<Record<string, readonly string[]>>;
  };
  /** Manual record and confirm works everywhere; these are the online ways on top. */
  onlinePayments: readonly ("RAZORPAY" | "UPI")[];
  /** Channels on by default; a kitchen switches each one (W8). */
  chatDefaults: readonly ChatChannel[];
  /** Cash is rounded to this step (no small coins), or null (W8 Task 6). Cards never round. */
  cashRoundTo: number | null;
  /** What the allergen form offers first (W6b); every other code stays available below it. Lists checked 2026-12-25. */
  allergens: readonly Allergen[];
};

export const COUNTRY_CODES: readonly CountryCode[] = ["IN", "US", "GB", "CA", "AU"];

// Names only: GST state codes join in W6. Same list as src/lib/india-states.ts (India Post PIN code: https://www.indiapost.gov.in/speedpost/locate-us).
const INDIA_STATES = ["Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh", "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal"];

// Source: USPS Publication 28, Appendix B (state abbreviations, incl. DC; "Five-Digit ZIP Code"): https://pe.usps.com/text/pub28/28apb.htm
const US_STATES: readonly Region[] = [
  ["AL", "Alabama"], ["AK", "Alaska"], ["AZ", "Arizona"], ["AR", "Arkansas"], ["CA", "California"], ["CO", "Colorado"], ["CT", "Connecticut"], ["DE", "Delaware"], ["DC", "District of Columbia"], ["FL", "Florida"], ["GA", "Georgia"], ["HI", "Hawaii"], ["ID", "Idaho"], ["IL", "Illinois"], ["IN", "Indiana"], ["IA", "Iowa"], ["KS", "Kansas"], ["KY", "Kentucky"], ["LA", "Louisiana"], ["ME", "Maine"], ["MD", "Maryland"], ["MA", "Massachusetts"], ["MI", "Michigan"], ["MN", "Minnesota"], ["MS", "Mississippi"], ["MO", "Missouri"], ["MT", "Montana"], ["NE", "Nebraska"], ["NV", "Nevada"], ["NH", "New Hampshire"], ["NJ", "New Jersey"], ["NM", "New Mexico"], ["NY", "New York"], ["NC", "North Carolina"], ["ND", "North Dakota"], ["OH", "Ohio"], ["OK", "Oklahoma"], ["OR", "Oregon"], ["PA", "Pennsylvania"], ["RI", "Rhode Island"], ["SC", "South Carolina"], ["SD", "South Dakota"], ["TN", "Tennessee"], ["TX", "Texas"], ["UT", "Utah"], ["VT", "Vermont"], ["VA", "Virginia"], ["WA", "Washington"], ["WV", "West Virginia"], ["WI", "Wisconsin"], ["WY", "Wyoming"],
].map(([code, name]) => ({ code, name }));

// Source: Canada Post, symbols and abbreviations: https://www.canadapost-postescanada.ca/cpc/en/support/articles/addressing-guidelines/symbols-and-abbreviations.page
const CA_PROVINCES: readonly Region[] = [
  ["AB", "Alberta"], ["BC", "British Columbia"], ["MB", "Manitoba"], ["NB", "New Brunswick"], ["NL", "Newfoundland and Labrador"], ["NT", "Northwest Territories"], ["NS", "Nova Scotia"], ["NU", "Nunavut"], ["ON", "Ontario"], ["PE", "Prince Edward Island"], ["QC", "Quebec"], ["SK", "Saskatchewan"], ["YT", "Yukon"],
].map(([code, name]) => ({ code, name }));

// Source: Australia Post addressing standards (ACT NSW NT QLD SA TAS VIC WA): https://auspost.com.au/content/dam/auspost_corp/media/documents/Appendix-01.pdf
const AU_STATES: readonly Region[] = [
  ["NSW", "New South Wales"], ["VIC", "Victoria"], ["QLD", "Queensland"], ["WA", "Western Australia"], ["SA", "South Australia"], ["TAS", "Tasmania"], ["ACT", "Australian Capital Territory"], ["NT", "Northern Territory"],
].map(([code, name]) => ({ code, name }));

// Currencies: ISO 4217 maintenance agency (SIX): https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html
// Phone codes: ITU-T E.164 assigned country codes: https://www.itu.int/pub/T-SP-E.164D
// Zones: IANA tz database: https://data.iana.org/time-zones/tzdb/zone1970.tab
// Paper: ISO 216 (A4); the US and Canada use Letter (8.5 × 11 in).
export const COUNTRIES_BY_CODE: Readonly<Record<CountryCode, Country>> = {
  IN: {
    code: "IN",
    name: "India",
    currency: "INR",
    locale: "en-IN",
    phoneCode: "+91",
    timeZones: ["Asia/Kolkata"],
    measurementSystem: "METRIC",
    paper: "a4",
    weekStartsOn: 0,
    postcodeLabel: "PIN code",
    regions: { label: "State", required: true, list: INDIA_STATES.map((name) => ({ name })) },
    // Today's GST split: CGST + SGST inside the state, IGST across states; invoice totals include GST (splitInclusiveGst).
    tax: { name: "GST", lineNames: ["CGST", "SGST", "IGST"], maxLines: 2, pricesIncludeTax: true, idLabel: "GSTIN" },
    onlinePayments: ["RAZORPAY", "UPI"],
    chatDefaults: ["WHATSAPP"],
    cashRoundTo: null,
    // FSSAI, Labelling and Display Regulations 2020, 5(14), version IX (04.12.2026): https://www.fssai.gov.in/docs/food-law/regulations/Comp_Labelling_Display_Version_IX_04_12_2026.pdf
    // It names peanuts and tree nuts together as "Nut". Regulation 9(3) leaves event caterers out of showing allergens on menus.
    allergens: [...GLUTEN_CEREALS, "CRUSTACEAN", "MILK", "EGG", "FISH", "PEANUT", ...TREE_NUTS, "TREE_NUT", "SOY", "SULPHITE"],
  },
  US: {
    code: "US",
    name: "United States",
    currency: "USD",
    locale: "en-US",
    phoneCode: "+1",
    timeZones: ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu"],
    measurementSystem: "US_CUSTOMARY",
    paper: "letter",
    weekStartsOn: 0,
    postcodeLabel: "ZIP code",
    regions: { label: "State", required: true, list: US_STATES },
    // State and local sales tax go in as one rate; shelf prices exclude it.
    tax: { name: "Sales tax", lineNames: ["Sales tax"], maxLines: 1, pricesIncludeTax: false, idLabel: "Sales tax permit or EIN" },
    onlinePayments: [],
    chatDefaults: ["SMS", "CALL"],
    cashRoundTo: null,
    // FDA, the 9 major allergens; tree nuts from Table 1 (edition 5; black, California and Japanese walnut count as walnut), molluscs are not one (B.9):
    // https://www.fda.gov/media/117410/download
    allergens: ["MILK", "EGG", "FISH", "CRUSTACEAN", ...TREE_NUTS, "TREE_NUT", "PEANUT", "WHEAT", "SOY", "SESAME"],
  },
  GB: {
    code: "GB",
    name: "United Kingdom",
    currency: "GBP",
    locale: "en-GB",
    phoneCode: "+44",
    timeZones: ["Europe/London"],
    measurementSystem: "METRIC",
    paper: "a4",
    weekStartsOn: 1,
    // Postcode: https://www.gov.uk/find-local-council ("Enter a postcode")
    postcodeLabel: "Postcode",
    regions: { label: "County", required: false, list: [] },
    // Source: HMRC VAT Notice 700: https://www.gov.uk/guidance/vat-guide-notice-700; consumer prices show VAT included: https://www.gov.uk/tax-on-shopping/where-you-see-vat
    tax: { name: "VAT", lineNames: ["VAT"], maxLines: 1, pricesIncludeTax: true, idLabel: "VAT number" },
    onlinePayments: [],
    chatDefaults: ["WHATSAPP", "SMS"],
    cashRoundTo: null,
    // The 14 allergens, with the 8 nuts the law names (pine nut is not one): https://www.gov.uk/government/publications/allergen-guidance-for-food-businesses/allergen-guidance-for-food-businesses
    allergens: ["CELERY", ...GLUTEN_CEREALS, "CRUSTACEAN", "EGG", "FISH", "LUPIN", "MILK", "MOLLUSC", "MUSTARD", "PEANUT", "SESAME", "SOY", "SULPHITE", ...TREE_NUTS.filter((nut) => nut !== "PINE_NUT"), "TREE_NUT"],
  },
  CA: {
    code: "CA",
    name: "Canada",
    currency: "CAD",
    locale: "en-CA",
    phoneCode: "+1",
    timeZones: ["America/Toronto", "America/Vancouver", "America/Edmonton", "America/Winnipeg", "America/Halifax", "America/St_Johns", "America/Regina"],
    measurementSystem: "METRIC",
    paper: "letter",
    weekStartsOn: 0,
    // Postal code: https://www.canadapost-postescanada.ca/cpc/en/tools/find-a-postal-code.page
    postcodeLabel: "Postal code",
    regions: { label: "Province or territory", required: true, list: CA_PROVINCES },
    tax: {
      name: "GST/HST",
      lineNames: ["GST/HST", "PST"],
      maxLines: 2,
      pricesIncludeTax: false,
      idLabel: "GST/HST number",
      // Source: CRA GST/HST and PST rates by province: https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/charge-collect-which-rate.html
      // QST: https://www.revenuquebec.ca/en/businesses/consumption-taxes/gsthst-and-qst/ · BC PST: https://www2.gov.bc.ca/gov/content/taxes/sales-taxes/pst
      // SK PST: https://www.saskatchewan.ca/business/taxes-licensing-and-reporting/provincial-taxes-policies-and-bulletins/provincial-sales-tax · MB RST: https://www.gov.mb.ca/finance/taxation/taxes/retail.html
      regionLineNames: {
        ON: ["HST"], NB: ["HST"], NS: ["HST"], NL: ["HST"], PE: ["HST"],
        QC: ["GST", "QST"],
        BC: ["GST", "PST"], SK: ["GST", "PST"],
        MB: ["GST", "RST"],
        AB: ["GST"], NT: ["GST"], NU: ["GST"], YT: ["GST"],
      },
    },
    onlinePayments: [],
    chatDefaults: ["SMS", "CALL"],
    // No penny since 2013: cash totals round to 5 cents.
    cashRoundTo: 0.05,
    // CFIA, priority allergens and gluten sources: https://inspection.canada.ca/en/food-labels/labelling/consumers/food-allergies
    allergens: ["EGG", "MILK", "MUSTARD", "PEANUT", "CRUSTACEAN", "MOLLUSC", "FISH", "SESAME", "SOY", "SULPHITE", ...TREE_NUTS, "TREE_NUT", ...GLUTEN_CEREALS],
  },
  AU: {
    code: "AU",
    name: "Australia",
    currency: "AUD",
    locale: "en-AU",
    phoneCode: "+61",
    timeZones: ["Australia/Sydney", "Australia/Melbourne", "Australia/Brisbane", "Australia/Adelaide", "Australia/Perth", "Australia/Darwin", "Australia/Hobart"],
    measurementSystem: "METRIC",
    paper: "a4",
    weekStartsOn: 1,
    postcodeLabel: "Postcode",
    regions: { label: "State or territory", required: true, list: AU_STATES },
    // Source: ATO, what a tax invoice needs ("Total price includes GST", seller's ABN): https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/tax-invoices/what-your-invoice-needs-to-include
    // ABN: https://abr.business.gov.au/Help/AbnFormat
    tax: { name: "GST", lineNames: ["GST"], maxLines: 1, pricesIncludeTax: true, idLabel: "ABN" },
    onlinePayments: [],
    chatDefaults: ["WHATSAPP", "SMS"],
    // No 1 and 2 cent coins since 1992: cash totals round to 5 cents.
    cashRoundTo: 0.05,
    // FSANZ, foods to be declared by these names: https://www.foodstandards.gov.au/business/labelling/allergen-labelling
    allergens: ["WHEAT", "FISH", "CRUSTACEAN", "MOLLUSC", "EGG", "MILK", "LUPIN", "PEANUT", "SOY", "SESAME", ...TREE_NUTS, "TREE_NUT", "BARLEY", "OATS", "RYE", "SULPHITE"],
  },
};

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && (COUNTRY_CODES as readonly string[]).includes(value);
}

const digitsOf = (s: string) => [...s].map(Number);

// No official page publishes the UK VAT or Canadian BN check; both follow python-stdnum (stdnum/gb/vat.py, stdnum/ca/bn.py).
/** UK VAT: weights 8..2 on digits 1–7 plus the 2-digit check; the total is 0 (old rule) or 42 (97-55 rule, since 2010) mod 97. */
function isGbVat(n: string): boolean {
  const m = /^(?:GB)?(\d{9})(?:\d{3})?$/.exec(n);
  if (!m) return false;
  const d = digitsOf(m[1]);
  const total = d.slice(0, 7).reduce((sum, x, i) => sum + x * (8 - i), 0) + d[7] * 10 + d[8];
  return total % 97 === 0 || total % 97 === 42;
}

/** Canadian Business Number: 9 digits passing Luhn, optionally the GST/HST program account RT + 4 digits. */
function isCaBn(n: string): boolean {
  const m = /^(\d{9})(?:RT\d{4})?$/.exec(n);
  if (!m) return false;
  const sum = digitsOf(m[1]).reverse().reduce((s, x, i) => s + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : x), 0);
  return sum % 10 === 0;
}

/** ABN (ATO): take 1 off the first digit, weight the 11 digits, the sum divides by 89. */
function isAbn(n: string): boolean {
  if (!/^\d{11}$/.test(n)) return false;
  const weights = [10, 1, 3, 5, 7, 9, 11, 13, 15, 17, 19];
  const d = digitsOf(n);
  d[0] -= 1;
  return d.reduce((s, x, i) => s + x * weights[i], 0) % 89 === 0;
}

/** Whether a typed tax ID has the country's format; blank is fine everywhere (the ID is optional, as GSTIN is today). */
export function checkTaxId(code: CountryCode, value: string): boolean {
  const upper = value.trim().toUpperCase();
  if (!upper) return true;
  if (code === "IN") return GSTIN.test(upper); // the same cleaning checkBuyer does
  const n = upper.replace(/[\s.-]/g, "");
  if (code === "GB") return isGbVat(n);
  if (code === "CA") return isCaBn(n);
  if (code === "AU") return isAbn(n);
  return /^[A-Z0-9]{1,30}$/.test(n); // US: state permits and EINs share no format
}

// Postcode shapes. IN: India Post, 6-digit PIN (the same check as checkBuyer). US: USPS Publication 28, ZIP or ZIP+4.
// GB: Royal Mail, outward code (area letters, district) + space + inward code (digit, 2 letters). CA: Canada Post, A1A 1A1 without D F I O Q U, and no W or Z first.
// AU: Australia Post, 4 digits. Sources not reopened on 2026-12-30.
const POSTCODE: Readonly<Record<CountryCode, RegExp>> = {
  IN: /^\d{6}$/,
  US: /^\d{5}(?:-\d{4})?$/,
  GB: /^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$/,
  CA: /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/,
  AU: /^\d{4}$/,
};

/** Whether a typed postcode has the country's shape, in any case; blank is fine (the forms decide whether it is required). */
export function checkPostcode(code: CountryCode, value: string): boolean {
  const v = value.trim().toUpperCase();
  return !v || POSTCODE[code].test(v);
}

/** Whether a typed region is one of the country's (its name or code, any case). A country with no list (the UK's counties) takes any text. */
export function isKnownRegion(code: CountryCode, value: string): boolean {
  const v = value.trim().toLowerCase();
  const list = COUNTRIES_BY_CODE[code].regions.list;
  return !list.length || list.some((r) => r.name.toLowerCase() === v || r.code?.toLowerCase() === v);
}

/** "ZIP code", "postcode", "postal code": the country's label as it reads inside a sentence. */
export const postcodeWords = (code: CountryCode) => COUNTRIES_BY_CODE[code].postcodeLabel.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());

/** A kitchen's typed region and postcode abroad: the message for the first one its form would refuse, or null. Blank is fine. India is not checked: its forms take free text, as today. */
export function checkAddressAbroad(code: CountryCode, a: { region?: string | null; postcode?: string | null }): string | null {
  if (code === "IN") return null;
  if (a.region?.trim() && !isKnownRegion(code, a.region)) return `Choose the ${COUNTRIES_BY_CODE[code].regions.label.toLowerCase()} from the list.`;
  if (!checkPostcode(code, a.postcode ?? "")) return `Enter a valid ${postcodeWords(code)}.`;
  return null;
}

export type AddressParts ={ line1?: string | null; line2?: string | null; city?: string | null; region?: string | null; postcode?: string | null };

/**
 * The printed lines of an address, empty parts dropped. India: one line, joined with ", " exactly as invoices print it today.
 * US (USPS Publication 28): "Austin, TX 78701". UK (Royal Mail): town, county and postcode each on a line. Canada (Canada Post): "Ottawa ON K1A 0B1".
 * Australia (Australia Post): "SYDNEY NSW 2000", the town in capitals.
 */
export function formatAddress(code: CountryCode, a: AddressParts): string[] {
  // India skips the trim so a saved address prints byte for byte as before (the India lock).
  if (code === "IN") return [[a.line1, a.line2, a.city, a.region, a.postcode].filter(Boolean).join(", ")].filter(Boolean);
  const parts = (...xs: (string | null | undefined)[]) => xs.map((x) => x?.trim() ?? "").filter(Boolean);
  const town = code === "AU" ? a.city?.toUpperCase() : a.city;
  const last =
    code === "GB" ? parts(town, a.region, a.postcode)
    : code === "US" ? [parts(town, parts(a.region, a.postcode).join(" ")).join(", ")]
    : [parts(town, a.region, a.postcode).join(" ")];
  return parts(a.line1, a.line2, ...last);
}

/**
 * Whether Platterly's own WhatsApps (team alerts, the order's "Create & Send WhatsApp", Ops billing messages) go to a
 * kitchen in this country: where its chat buttons start with WhatsApp, so India, the UK and Australia (Sharath, 2026-12-31).
 */
export function usesWhatsApp(code: string | null | undefined): boolean {
  return countryOf(code).chatDefaults.includes("WHATSAPP");
}

/** The country for a stored or typed code; "UK" means GB, and anything unknown means India. */
export function countryOf(code: string | null | undefined): Country {
  const upper = (code ?? "").trim().toUpperCase();
  const key = upper === "UK" ? "GB" : upper;
  return isCountryCode(key) ? COUNTRIES_BY_CODE[key] : COUNTRIES_BY_CODE.IN;
}
