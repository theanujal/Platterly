import { useMemo } from "react";
import { useFormatter as useIntlFormatter } from "use-intl";
import { useKitchenMoney } from "./auth";
import { formatMoney } from "./money";

// Not `Parameters<formatter.number>[1]`: number() is overloaded and that picks the format-name overload (a string).
type NumberOptions = Intl.NumberFormatOptions;

/**
 * use-intl's formatter, except numbers and money: Latin digits grouped the kitchen's way in every language (India 1,25,000, Sharath
 * 2026-12-02, because CLDR groups kn and ml by thousands; abroad 125,000) and money in the kitchen's currency (W4).
 * Dates and relative times still follow the app's language.
 */
export function useFormatter() {
  const base = useIntlFormatter();
  const km = useKitchenMoney();
  return useMemo(
    () => ({
      ...base,
      symbol: km.symbol,
      number: (value: number, options?: NumberOptions) => new Intl.NumberFormat(km.locale, options).format(value),
      money: (value: number, maximumFractionDigits?: number) => formatMoney(km, value, maximumFractionDigits),
    }),
    [base, km.currency, km.locale], // eslint-disable-line react-hooks/exhaustive-deps
  );
}
