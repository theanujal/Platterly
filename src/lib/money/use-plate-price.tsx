"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Country } from "@platterly/contract";
import type { TaxLine } from "@platterly/contract/tax";
import { platePrice } from "./plate-price";
import { useMoney } from "./use-money";

type PlateTax = { lines: TaxLine[]; country: Pick<Country, "tax"> };

// Only the storefront sets it: inside the app the same components show the price alone.
const PlateTaxContext = createContext<PlateTax | null>(null);

export function PlateTaxProvider({ value, children }: { value: PlateTax; children: ReactNode }) {
  return <PlateTaxContext.Provider value={value}>{children}</PlateTaxContext.Provider>;
}

/** A price as the storefront's customer must see it, with the kitchen's tax (worldwide W6). */
export function usePlatePrice(): (price: number) => { main: string; detail: string | null } {
  const { money, currency, locale } = useMoney();
  const tax = useContext(PlateTaxContext);
  return (price) => (tax ? platePrice(price, tax.lines, tax.country, { currency, locale }) : { main: money(price), detail: null });
}
