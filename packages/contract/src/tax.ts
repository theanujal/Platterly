/**
 * Tax added on top of the price, for every kitchen (worldwide step W6). Client-safe: it imports only the country file (no Node crypto),
 * so client components reach it through the subpath alias `@platterly/contract/tax`, never the package index.
 * Plan: sharat-docs/plans/2026-12-24-worldwide-w6-tax.md. Orders made before W6 hold GST inside
 * their price; their split stays in src/modules/invoices/invoice-status.ts.
 */
import { countryOf, type CountryCode } from "./country";

// Rules checked 2026-12-24, the pages themselves opened 2026-12-25. "Search extract" = the page refused to open, so only the search engine's text of it was seen.
// UK, what a VAT invoice shows (4.1): https://www.gov.uk/guidance/record-keeping-for-vat-notice-70021
// Australia, "tax invoice", ABN, GST amount, the buyer's name from $1,000:
//   https://www.ato.gov.au/businesses-and-organisations/gst-excise-and-indirect-taxes/gst/tax-invoices/what-your-invoice-needs-to-include
// Canada, GST/HST number and amount from $100, the buyer's name and payment terms from $500:
//   https://www.canada.ca/en/revenue-agency/services/tax/businesses/topics/gst-hst-businesses/calculate-prepare-report/input-tax-credit.html
// Quebec, QST 9.975% on the price without GST, half a cent rounds up; 9.97%, 14.97% and 14.975% must never be printed:
//   https://www.revenuquebec.ca/en/businesses/consumption-taxes/gsthst-and-qst/collecting-gst-and-qst/calculating-the-taxes/
//   both registration numbers from $100 (search extract): https://www.revenuquebec.ca/en/businesses/consumption-taxes/gsthst-and-qst/collecting-gst-and-qst/preparing-invoices/
// US: no federal rule. Texas, the tax is stated separately, half a cent rounds up: https://comptroller.texas.gov/taxes/sales/faq/collection.php

/** `number` is the line's own registration number, where a second tax has one (QST). */
export type TaxLine = { name: string; rate: number; number?: string };
export type ChargedTaxLine = TaxLine & { amount: number };

export const MAX_TAX_RATE = 30;
const MAX_NUMBER_LENGTH = 30;

/**
 * The tax added on top of an amount. Every line is worked out on the same amount, never on another tax. The sums run in whole cents
 * and thousandths of a percent, so half a cent always rounds up.
 */
export function taxOn(amount: number, lines: readonly TaxLine[]): { net: number; tax: number; gross: number; lines: ChargedTaxLine[] } {
  if (lines.length === 0 || !(amount > 0)) return { net: amount, tax: 0, gross: amount, lines: lines.map((line) => ({ ...line, amount: 0 })) };
  const cents = Math.round(amount * 100);
  const charged = lines.map((line) => Math.round((cents * Math.round(line.rate * 1000)) / 100_000));
  const total = charged.reduce((sum, c) => sum + c, 0);
  return { net: cents / 100, tax: total / 100, gross: (cents + total) / 100, lines: lines.map((line, i) => ({ ...line, amount: charged[i] / 100 })) };
}

/** Tax lines from a JSON column. Anything malformed is dropped; a line saved without an amount has 0. */
export function parseTaxLines(value: unknown): ChargedTaxLine[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const line = raw as Partial<ChargedTaxLine> | null;
    if (!line || typeof line.name !== "string" || !Number.isFinite(line.rate)) return [];
    return [{ name: line.name, rate: line.rate as number, ...(typeof line.number === "string" && line.number ? { number: line.number } : {}), amount: Number.isFinite(line.amount) ? (line.amount as number) : 0 }];
  });
}

/** The tax names a country's form offers, and the ones to start with. Canada's depend on the province (its code or its name). */
export function taxNamesFor(code: CountryCode, region?: string | null): { offered: readonly string[]; preset: readonly string[] } {
  const { regions, tax } = countryOf(code);
  if (!tax.regionLineNames) return { offered: tax.lineNames, preset: tax.lineNames };
  const typed = (region ?? "").trim().toLowerCase();
  const match = regions.list.find((r) => r.name.toLowerCase() === typed || r.code?.toLowerCase() === typed);
  return {
    offered: [...new Set(Object.values(tax.regionLineNames).flat())].sort(),
    preset: (match?.code && tax.regionLineNames[match.code]) || [],
  };
}

/** What is wrong with typed tax lines, or null. */
export function taxLineError(lines: TaxLine[], code: CountryCode): string | null {
  const { maxLines } = countryOf(code).tax;
  if (lines.length > maxLines) return maxLines === 1 ? "You can add only one tax." : `You can add up to ${maxLines} taxes.`;
  const { offered } = taxNamesFor(code);
  if (lines.some((line) => !offered.includes(line.name))) return "Choose a tax name from the list.";
  if (new Set(lines.map((line) => line.name)).size < lines.length) return "Each tax can be added only once.";
  if (lines.some(({ rate }) => !(rate >= 0 && rate <= MAX_TAX_RATE) || Math.abs(rate * 1000 - Math.round(rate * 1000)) > 1e-6)) return `A tax rate must be from 0 to ${MAX_TAX_RATE}, with up to 3 decimals.`;
  if (lines.some((line) => (line.number?.length ?? 0) > MAX_NUMBER_LENGTH)) return `A registration number can have up to ${MAX_NUMBER_LENGTH} characters.`;
  return null;
}

export const taxLabel = (line: TaxLine): string => `${line.name} ${line.rate}%`;
