import { useMemo } from "react";
import { useFormatter as useIntlFormatter } from "use-intl";

// Not `Parameters<formatter.number>[1]`: number() is overloaded and that picks the format-name overload (a string).
type NumberOptions = Intl.NumberFormatOptions;

/**
 * use-intl's formatter, except numbers: always Latin digits grouped the Indian way (1,25,000) in every language (Sharath, 2026-12-02),
 * because CLDR groups kn and ml by thousands. Dates and relative times still follow the app's language.
 */
export function useFormatter() {
  const base = useIntlFormatter();
  return useMemo(() => ({ ...base, number: (value: number, options?: NumberOptions) => new Intl.NumberFormat("en-IN", options as Intl.NumberFormatOptions).format(value) }), [base]);
}
