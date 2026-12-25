import type { Country } from "@platterly/contract";
import type { KitchenMoney } from "@platterly/contract/money";
import { taxOn, type TaxLine } from "@platterly/contract/tax";
import { formatFor } from "./format";

/** The plate price on an approval or quotation page: the storefront's wording, with the tax the price was made with. */
export const approvalPlate = (price: number, view: { money: KitchenMoney; plateTax: { lines: readonly TaxLine[]; country: Pick<Country, "tax"> } }): string =>
  `${platePrice(price, view.plateTax.lines, view.plateTax.country, view.money).main} / plate`;

/**
 * A storefront price before the bill lists its tax (worldwide W6). Where shown prices must include the tax (UK, Australia, India), the
 * full price is `main` and the price without tax is `detail`. In the US and Canada the price stays without it. Client-safe.
 */
export function platePrice(price: number, lines: readonly TaxLine[], country: Pick<Country, "tax">, km: KitchenMoney): { main: string; detail: string | null } {
  const { money } = formatFor(km);
  const { tax, gross } = taxOn(price, lines);
  if (tax === 0) return { main: money(price), detail: null };
  const { name, pricesIncludeTax } = country.tax;
  return pricesIncludeTax ? { main: `${money(gross)} with ${name}`, detail: `${money(price)} + ${name}` } : { main: `${money(price)} + tax`, detail: null };
}
