import { parsePhoneNumber } from "react-phone-number-input";
// The sub-path, not the contract's index: the index pulls in node:crypto, which a browser bundle cannot load.
import { COUNTRIES_BY_CODE, COUNTRY_CODES, isCountryCode, type CountryCode } from "../../../../../packages/contract/src/country";

/** The five countries the sign-up form offers, in the contract's order (W7). */
export const SIGNUP_COUNTRIES = COUNTRY_CODES.map((code) => ({ code, name: COUNTRIES_BY_CODE[code].name }));

/** Where a new business is, guessed from its phone number until the person picks one; India when the number is not from one of the five. */
export function countryFromPhone(phone: string): CountryCode {
  const parsed = phone ? parsePhoneNumber(phone) : undefined;
  if (isCountryCode(parsed?.country)) return parsed.country;
  // A +44 number can read as Guernsey or Jersey, and a half-typed one has no country yet: go by the calling code (+1 gives the US, listed before Canada).
  return COUNTRY_CODES.find((code) => parsed && COUNTRIES_BY_CODE[code].phoneCode === `+${parsed.countryCallingCode}`) ?? "IN";
}
