import type { ChargedTaxLine } from "@platterly/contract/tax";
import { round2 } from "@/modules/payments/payment-math";

/** Worldwide W6 — the tax on a kitchen's invoices, for the Finance report outside India: one row per location, tax name and rate. Pure functions. */
export type TaxSummaryRow = { location: string | null; name: string; rate: number; net: number; tax: number; invoices: number };
export type TaxSummary = { rows: TaxSummaryRow[]; totalTax: number };

export function computeTaxSummary(invoices: { taxLines: ChargedTaxLine[]; taxableValue: number; locationName: string | null }[]): TaxSummary {
  const rows = new Map<string, TaxSummaryRow>();
  for (const invoice of invoices) {
    for (const { name, rate, amount } of invoice.taxLines) {
      const key = JSON.stringify([invoice.locationName, name, rate]);
      const row = rows.get(key) ?? { location: invoice.locationName, name, rate, net: 0, tax: 0, invoices: 0 };
      rows.set(key, { ...row, net: round2(row.net + invoice.taxableValue), tax: round2(row.tax + amount), invoices: row.invoices + 1 });
    }
  }
  const sorted = [...rows.values()].sort((a, b) => (a.location ?? "").localeCompare(b.location ?? "") || a.name.localeCompare(b.name) || a.rate - b.rate);
  return { rows: sorted, totalTax: round2(sorted.reduce((sum, r) => sum + r.tax, 0)) };
}
