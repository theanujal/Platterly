"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { KitchenMoney } from "@platterly/contract/money";
import { formatFor, type MoneyFormat } from "./format";

// Outside a provider (a test render, a page outside the app layout) it is India, as every page printed before W4.
const INDIA: KitchenMoney = { currency: "INR", locale: "en-IN" };
const MoneyContext = createContext<KitchenMoney>(INDIA);

/** Set by src/app/(app)/layout.tsx from the organization row it already reads. Signed-out pages pass their kitchen's money as a prop instead. */
export function MoneyProvider({ value, children }: { value: KitchenMoney; children: ReactNode }) {
  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>;
}

/** The signed-in kitchen's money formatters in a client component (W4). */
export const useMoney = (): MoneyFormat => formatFor(useContext(MoneyContext));
