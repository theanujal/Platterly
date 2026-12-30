import { parseBuyer, type Buyer } from "./billing";
import { checkPostcode, checkTaxId, COUNTRIES_BY_CODE, GSTIN, isKnownRegion, postcodeWords, type CountryCode } from "./country";
import { fail, isIsoDate, isRecord, ok, type ParseResult } from "./result";

export { GSTIN };

/**
 * A business's saved billing details (F12.2.1): the name, address and GSTIN that start every purchase filled in and that the Account lets the Admin edit.
 * One record per business, kept by ops (the money side). The same checks run in the Store form, in the Account form and again in ops, so a hand-made request
 * cannot save a GSTIN or PIN code that the forms would have refused. An invoice keeps its own frozen copy of the details, so editing them never rewrites one.
 */

const PINCODE = /^\d{6}$/;

export type BuyerField = "name" | "addressLine1" | "city" | "state" | "postalCode" | "gstin";
export type ProfileField = BuyerField | "contactName" | "contactEmail" | "contactPhone" | "country";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
/** An Indian mobile number: ten digits starting 6 to 9, with an optional +91 or 0 in front and spaces or dashes anywhere. */
export function isIndianMobile(value: string): boolean {
  const digits = value.replace(/[\s-]/g, "").replace(/^(\+91|91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits);
}

// shortcut: number shapes per country (national number after the calling code or a leading 0), not libphonenumber-js, which Ops does not install; switch if a real number is refused.
// US and Canada: NANP area code and exchange start 2–9. UK: 9 or 10 digits after 0. Australia: 9 digits after 0, landlines 2, 3, 7, 8 and mobiles 4.
const PHONE: Readonly<Record<Exclude<CountryCode, "IN">, RegExp>> = {
  US: /^(?:\+?1)?[2-9]\d{2}[2-9]\d{6}$/,
  CA: /^(?:\+?1)?[2-9]\d{2}[2-9]\d{6}$/,
  GB: /^(?:\+44|0)[1-9]\d{8,9}$/,
  AU: /^(?:\+61|0)[23478]\d{8}$/,
};

/** The Account's Billing Details form also needs a billing contact and the country; the Store checkout does not ask for them, so `checkBuyer` alone leaves them out. No code, or India, is today's India check. */
export function checkBillingProfile(buyer: Buyer, code: CountryCode = "IN"): Partial<Record<ProfileField, string>> {
  const errors: Partial<Record<ProfileField, string>> = checkBuyer(buyer, code);
  if (!buyer.contactName?.trim()) errors.contactName = "Enter the billing contact person.";
  if (!EMAIL.test(buyer.contactEmail?.trim() ?? "")) errors.contactEmail = "Enter a valid billing email.";
  if (code === "IN") {
    if (!isIndianMobile(buyer.contactPhone ?? "")) errors.contactPhone = "Enter a 10-digit mobile number.";
  } else if (!PHONE[code].test((buyer.contactPhone ?? "").replace(/[\s().-]/g, ""))) errors.contactPhone = "Enter a valid phone number.";
  if (!buyer.country?.trim()) errors.country = "Choose the country.";
  return errors;
}

/** Field by field problems with a set of billing details for a business in `code` (India when left out, today's check); empty when they are fine. The tax ID is optional, and accepted in lower case. */
export function checkBuyer(buyer: Buyer, code: CountryCode = "IN"): Partial<Record<BuyerField, string>> {
  const errors: Partial<Record<BuyerField, string>> = {};
  if (!buyer.name?.trim()) errors.name = "Enter your business name.";
  if (!buyer.addressLine1?.trim()) errors.addressLine1 = "Enter the billing address.";
  if (!buyer.city?.trim()) errors.city = "Enter the city.";
  const gstin = buyer.gstin?.trim().toUpperCase() ?? "";
  if (code === "IN") {
    if (!buyer.state?.trim()) errors.state = "Enter the state.";
    if (!PINCODE.test(buyer.postalCode?.trim() ?? "")) errors.postalCode = "Enter a 6-digit PIN code.";
    if (gstin && !GSTIN.test(gstin)) errors.gstin = "Enter a valid 15-character GSTIN, or leave it blank.";
    return errors;
  }
  const country = COUNTRIES_BY_CODE[code];
  const region = buyer.state?.trim() ?? "";
  if (region ? !isKnownRegion(code, region) : country.regions.required) errors.state = `Choose the ${country.regions.label.toLowerCase()}.`;
  const postcode = buyer.postalCode?.trim() ?? "";
  if (!postcode || !checkPostcode(code, postcode)) errors.postalCode = `Enter a valid ${postcodeWords(code)}.`;
  if (!checkTaxId(code, gstin)) errors.gstin = `Enter a valid ${country.tax.idLabel}, or leave it blank.`;
  return errors;
}
