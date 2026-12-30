"use client";

import "react-phone-number-input/style.css";
import PhoneInput, { type Country } from "react-phone-number-input";

/**
 * The same country-flag phone input Caterly's sign-up used (react-phone-number-input, India first, any country allowed, the calling code is fixed and
 * only the national number is typed). Gives back "+919876543210", or "" while empty. Styled to sit in the Platform's `pa-field` rows.
 */
/** `country`: the calling code an empty box starts on (the business's country); India when left out, as before. */
export function PhoneField({ id, value, onChange, disabled, describedBy, invalid, country = "IN" }: { id: string; value: string; onChange: (v: string) => void; disabled?: boolean; describedBy?: string; invalid?: boolean; country?: Country }) {
  return (
    <PhoneInput
      id={id}
      international
      // Our own copies (public/flags, from country-flag-icons): the library's default sends every visitor's browser to a third-party site (#149).
      flagUrl="/flags/{XX}.svg"
      defaultCountry={country}
      countryCallingCodeEditable={false}
      limitMaxLength
      value={value.startsWith("+") ? value : undefined}
      onChange={(v) => onChange(v ?? "")}
      disabled={disabled}
      className="pa-phone"
      countrySelectProps={{ "aria-label": "Country calling code" }}
      numberInputProps={{ "aria-describedby": describedBy, "aria-invalid": invalid, name: "phone", autoComplete: "tel-national" }}
    />
  );
}
