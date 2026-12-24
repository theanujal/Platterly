"use client";

import { createContext, useContext, type ReactNode } from "react";
import { kitchenUnits, type KitchenUnits } from "@platterly/contract/units";

// Outside a provider (a test render, a page outside the app layout) it is India, as every page was before W5.
const UnitsContext = createContext<KitchenUnits>(kitchenUnits({}));

/** Set by src/app/(app)/layout.tsx from the organization row it already reads. */
export function UnitsProvider({ value, children }: { value: KitchenUnits; children: ReactNode }) {
  return <UnitsContext.Provider value={value}>{children}</UnitsContext.Provider>;
}

/** The signed-in kitchen's units in a client component (W5). */
export const useUnits = (): KitchenUnits => useContext(UnitsContext);
