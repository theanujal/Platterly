/**
 * Money and numbers for every Platterly kitchen (worldwide step W4). Client-safe: it imports only the country file (no Node crypto),
 * so client components reach it through the subpath alias `@platterly/contract/money`, never the package index.
 * Plan: sharat-docs/plans/2026-12-23-worldwide-w4-money.md. India's output is pinned in packages/contract/__tests__/money.test.ts.
 */
import { countryOf } from "./country";
import type { PlanOffer, PriceView } from "./billing";

/** The five currencies Platterly serves. Fiat only: no cryptocurrency, ever (Sharath, 2026-12-23). */
export const CURRENCIES = ["INR", "USD", "GBP", "CAD", "AUD"] as const;
export type Currency = (typeof CURRENCIES)[number];

const SYMBOLS: Readonly<Record<Currency, string>> = { INR: "₹", USD: "$", GBP: "£", CAD: "$", AUD: "$" };

/** India's number locale in every language: lakh grouping, Latin digits. Same value as NUMBER_LOCALE in src/lib/format/locale.ts (packages/ cannot import src/). */
const INDIA_NUMBER_LOCALE = "en-IN";

export function isCurrency(value: unknown): value is Currency {
  return typeof value === "string" && (CURRENCIES as readonly string[]).includes(value);
}

/** A stored currency code; anything else (blank, unknown, crypto) reads as INR. */
export const currencyOf = (code: string | null | undefined): Currency => (isCurrency(code) ? code : "INR");

export const currencySymbol = (currency: Currency): string => SYMBOLS[currency];

/** The currencies a Platterly plan can be priced in abroad (W9). India's price lives on the plan itself, so INR is never one of them. */
export const FOREIGN_PLAN_CURRENCIES = ["USD", "GBP", "CAD", "AUD"] as const satisfies readonly Currency[];
export type ForeignPlanCurrency = (typeof FOREIGN_PLAN_CURRENCIES)[number];

const PLAN_CURRENCY: Readonly<Record<string, ForeignPlanCurrency>> = { US: "USD", GB: "GBP", CA: "CAD", AU: "AUD" };

/** The currency a business pays Platterly's plans in, from its country (W9). India and any other country: rupees. */
export const planCurrencyOf = (countryCode: string | null | undefined): Currency => (countryCode ? (PLAN_CURRENCY[countryCode] ?? "INR") : "INR");

/**
 * The currency a business buys Platterly's plans in, as Ops decides it (saleCurrencyFor): a running paid subscription keeps its payments' currency, otherwise
 * the country's. Shared by the Platform store and Caterly's Subscription page (W9); `billing` is Ops's BillingView (newest payment first).
 */
export function saleCurrencyOf(countryCode: string | null | undefined, billing?: { subscription: { status: string; billingInterval: string | null } | null; payments: { currency?: Currency }[] } | null): Currency {
  const sub = billing?.subscription;
  const paid = sub?.status === "ACTIVE" && sub.billingInterval ? billing?.payments[0]?.currency : undefined;
  return paid ?? planCurrencyOf(countryCode);
}

/** A plan's prices in a currency: India's own (`monthly`/`annual`), or the plan's row for that currency abroad; null when it is not sold there (W9). */
export function planPricesIn(plan: PlanOffer, currency: Currency): { monthly: PriceView; annual: PriceView | null } | null {
  if (currency === "INR") return { monthly: plan.monthly, annual: plan.annual };
  const row = plan.prices?.find((p) => p.currency === currency);
  return row ? { monthly: row.monthly, annual: row.annual } : null;
}

/** exact = 2 decimals; upTo2 = 0 to 2; whole = none; auto = none when whole, else 2. */
export type MoneyStyle = "exact" | "upTo2" | "whole" | "auto";

const DIGITS: Readonly<Record<Exclude<MoneyStyle, "auto">, { minimumFractionDigits: number; maximumFractionDigits: number }>> = {
  exact: { minimumFractionDigits: 2, maximumFractionDigits: 2 },
  upTo2: { minimumFractionDigits: 0, maximumFractionDigits: 2 },
  whole: { minimumFractionDigits: 0, maximumFractionDigits: 0 },
};

function format(amount: unknown, symbol: string, currency: Currency, locale: string, style: MoneyStyle): string {
  const n = Number(amount);
  const digits = DIGITS[style === "auto" ? (Number.isInteger(n) ? "whole" : "exact") : style];
  // India keeps today's "₹-500.50" (W4 decision 6); the other countries write "-$500.50".
  if (n < 0 && currency !== "INR") return `-${symbol}${(-n).toLocaleString(locale, digits)}`;
  return `${symbol}${n.toLocaleString(locale, digits)}`;
}

/** An amount (number, numeric string or Prisma Decimal) in a currency, grouped the locale's way: money(1250, "INR", "en-IN") is "₹1,250.00". */
export const money = (amount: unknown, currency: Currency, locale: string, style: MoneyStyle = "exact"): string =>
  format(amount, SYMBOLS[currency], currency, locale, style);

/** For PDFs: the standard PDF font has no rupee glyph, so INR prints "Rs. "; $ and £ print as they are. Always 2 decimals. */
export const moneyPdf = (amount: unknown, currency: Currency, locale: string): string =>
  format(amount, currency === "INR" ? "Rs. " : SYMBOLS[currency], currency, locale, "exact");

/** A number that is not money (quantities, percents), grouped the kitchen's way. Up to 3 decimals by default, like toLocaleString. */
export const number = (n: number, locale: string, opts: { min?: number; max?: number } = {}): string =>
  n.toLocaleString(locale, { minimumFractionDigits: opts.min ?? 0, maximumFractionDigits: opts.max ?? 3 });

export type KitchenMoney = { currency: Currency; locale: string };

const HOME_LOCALE: Readonly<Record<Currency, string>> = { INR: INDIA_NUMBER_LOCALE, USD: "en-US", GBP: "en-GB", CAD: "en-CA", AUD: "en-AU" };

/** A saved document (invoice, receipt, quotation, PO) prints in its own currency and that currency's home style, whoever opens it. */
export const moneyFor = (currency: Currency): KitchenMoney => ({ currency, locale: HOME_LOCALE[currency] });

/** A kitchen's money settings from its organization row: India (or anything unknown) gets en-IN in every language, abroad the country's locale. */
export function kitchenMoney(org: { countryCode?: string | null; currency?: string | null }): KitchenMoney {
  const country = countryOf(org.countryCode);
  return { currency: currencyOf(org.currency), locale: country.code === "IN" ? INDIA_NUMBER_LOCALE : country.locale };
}
