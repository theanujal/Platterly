/**
 * The kitchen's currency and number locale from `/me` (W4). The app keeps its own small copy of `packages/contract/src/country.ts`
 * (locale per country) and `money.ts` (symbols), so Metro and Jest need no new paths. Fiat only: no cryptocurrency.
 */
export type KitchenMoney = { currency: string; locale: string; symbol: string };

const LOCALES: Record<string, string> = { IN: "en-IN", US: "en-US", GB: "en-GB", CA: "en-CA", AU: "en-AU" };
const SYMBOLS: Record<string, string> = { INR: "₹", USD: "$", GBP: "£", CAD: "$", AUD: "$" };

/** Takes the `/me` answer. India for anything missing or unknown, as on the web. */
export function kitchenMoney(me: { organization?: { countryCode?: string; currency?: string } } | undefined): KitchenMoney {
  const org = me?.organization;
  const currency = org?.currency && org.currency in SYMBOLS ? org.currency : "INR";
  return { currency, locale: LOCALES[org?.countryCode ?? "IN"] ?? "en-IN", symbol: SYMBOLS[currency] ?? "₹" };
}

export const formatMoney = (km: KitchenMoney, value: number, maximumFractionDigits = 2) =>
  new Intl.NumberFormat(km.locale, { style: "currency", currency: km.currency, maximumFractionDigits }).format(value);
