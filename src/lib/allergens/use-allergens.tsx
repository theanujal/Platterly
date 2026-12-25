"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Allergen } from "@platterly/contract/allergens";

// Outside a provider it is off, as every page was before W6b.
const AllergensContext = createContext<readonly Allergen[] | null>(null);

/** Set by src/app/(app)/layout.tsx: the allergens the kitchen's country lists first, or null while the kitchen does not work with allergens. */
export function AllergensProvider({ value, children }: { value: readonly Allergen[] | null; children: ReactNode }) {
  return <AllergensContext.Provider value={value}>{children}</AllergensContext.Provider>;
}

/** Null = show no allergen field or text at all. */
export const useAllergens = (): readonly Allergen[] | null => useContext(AllergensContext);
