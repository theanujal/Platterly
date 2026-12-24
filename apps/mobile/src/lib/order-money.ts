import type { OrderDetail } from "./types";

/** The order page's Money card: one row per tax (worldwide W6). Cents show only when there is a tax, so the rows still add up to the total. */
export function orderMoney(money: OrderDetail["money"], format: (value: number, maximumFractionDigits?: number) => string) {
  const show = (value: number) => format(value, money?.tax ? 2 : 0);
  return { show, tax: (money?.tax ?? []).filter((line) => line.amount > 0).map((line) => ({ label: `${line.name} ${line.rate}%`, value: show(line.amount) })) };
}
