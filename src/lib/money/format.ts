import { currencyOf, currencySymbol, money, moneyFor, number, type Currency, type KitchenMoney, type MoneyStyle } from "@platterly/contract/money";

export type MoneyFormat = {
  currency: Currency;
  locale: string;
  symbol: string;
  money: (amount: unknown, style?: MoneyStyle) => string;
  number: (n: number, opts?: { min?: number; max?: number }) => string;
};

/**
 * A kitchen's (or a document's) formatters without React (W4). Server pages, PDFs and exports build theirs from getKitchenMoney or a
 * document's currency; client components get the same object from useMoney(). Kept out of use-money.tsx: a "use client" module's
 * exports reach server code as client references, not functions.
 */
export function formatFor({ currency, locale }: KitchenMoney): MoneyFormat {
  return {
    currency,
    locale,
    symbol: currencySymbol(currency),
    money: (amount, style) => money(amount, currency, locale, style),
    number: (n, opts) => number(n, locale, opts),
  };
}

/** A saved document's (or list row's) amounts in its own `currency` column; works in server, client and shared components alike. */
export const docMoney = (currency: string | null | undefined): MoneyFormat["money"] => formatFor(moneyFor(currencyOf(currency))).money;
