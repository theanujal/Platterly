import { moneyFor, planPricesIn, saleCurrencyOf, type Currency } from "@platterly/contract/money";
import type { BillingView } from "@platterly/contract";
import type { SampleProduct } from "./sample-catalogue";

/** Rupee display for the Store: whole rupees when the amount is whole, two decimals otherwise. Amounts are shown, never recomputed. */
export const inr = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value);

/** The Store's money in a business's currency (W9), the same whole-or-two-decimals style; rupees are exactly inr(). */
export const price = (value: number, currency: Currency = "INR") =>
  currency === "INR" ? inr(value) : new Intl.NumberFormat(moneyFor(currency).locale, { style: "currency", currency, minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }).format(value);

export const NOT_ON_SALE = "Plans are not on sale in your country yet. Please contact Platterly.";

/** A plan's prices in a currency (the contract's rule, shared with Caterly): India's own, the plan's row abroad, or null. */
export const offerFor = planPricesIn;

/** The products as a business abroad sees them: only plans priced in its currency, in that currency. India: the same list, untouched. */
export function inCurrency(products: SampleProduct[], currency: Currency): SampleProduct[] {
  if (currency === "INR") return products;
  return products.map((product) => {
    const plans = product.plans.flatMap((plan) => {
      const offer = offerFor(plan, currency);
      return offer ? [{ ...plan, ...offer }] : [];
    });
    const from = plans.length ? Math.min(...plans.map((p) => p.monthly.total)) : null;
    return { ...product, currency, plans, tagline: from === null ? NOT_ON_SALE : `Plans from ${price(from, currency)} a month.` };
  });
}

/** The currency a business buys in, as Ops decides it (the contract's rule, shared with Caterly). */
export const storeCurrency = (country: string | null | undefined, billing?: BillingView | null): Currency => saleCurrencyOf(country, billing);

export type Interval = "MONTHLY" | "ANNUAL";
export const isInterval = (value: unknown): value is Interval => value === "MONTHLY" || value === "ANNUAL";

/** 18 Apr 2027. Dates in the sample data are ISO calendar dates, shown without any time zone shift. */
export const longDate = (iso: string) => !iso ? "—" : new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
