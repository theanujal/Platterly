"use client";

import { createContext, useContext, type ReactNode } from "react";
import { countryOf, type CountryCode } from "@platterly/contract/country";

// Outside a provider (a test render) it is India, as every page was before.
const CountryContext = createContext<CountryCode>("IN");

/** Set by each page or layout that shows a phone box or a tax number, from the organization row it already reads. */
export function CountryProvider({ value, children }: { value: string | null | undefined; children: ReactNode }) {
  return <CountryContext.Provider value={countryOf(value).code}>{children}</CountryContext.Provider>;
}

/** The kitchen's country in a client component. */
export const useCountry = (): CountryCode => useContext(CountryContext);
