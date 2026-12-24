import type { CountryCode } from "@platterly/contract";
import { parseTaxLines, taxLineError, type ChargedTaxLine, type TaxLine } from "@platterly/contract/tax";
import type { GstType } from "@/generated/prisma/enums";

/** The tax on top of an order or quotation (worldwide W6). Client-safe: both forms use it. */

export const MAX_GST_RATE = 28;

/** India's GST as tax lines: 5 is CGST 2.5 + SGST 2.5, or IGST 5. No rate is no tax. */
export function gstLines(rate: number, type: GstType): TaxLine[] {
  if (!(rate > 0)) return [];
  if (type === "IGST") return [{ name: "IGST", rate }];
  const half = Math.round(rate * 500) / 1000;
  return [{ name: "CGST", rate: half }, { name: "SGST", rate: half }];
}

/** The tax charged on a stored order or quotation: none when it is off, or when the row is from before W6 (GST is then inside its total). */
export function orderTaxOf(row: { taxLines: unknown; taxExtra: boolean; taxOff: boolean }): ChargedTaxLine[] {
  return row.taxExtra && !row.taxOff ? parseTaxLines(row.taxLines) : [];
}

/** The total without its tax. */
export const netTotal = (row: { total: unknown; taxTotal: unknown }): number => Math.round((Number(row.total) - Number(row.taxTotal)) * 100) / 100;

/** Whether these lines may be charged in this country. India: CGST + SGST at the same rate, or IGST alone, up to 28% in total. */
export function isOrderTaxValid(lines: TaxLine[], code: CountryCode): boolean {
  if (code !== "IN") return taxLineError(lines, code) === null;
  if (lines.length === 0) return true;
  if (lines.some((line) => !(line.rate >= 0)) || lines.reduce((sum, line) => sum + line.rate, 0) > MAX_GST_RATE) return false;
  if (lines.length === 1) return lines[0].name === "IGST";
  return lines.length === 2 && lines[0].name === "CGST" && lines[1].name === "SGST" && lines[0].rate === lines[1].rate;
}

const rates = (lines: TaxLine[]) => JSON.stringify(lines.map(({ name, rate }) => [name, rate]));

/** Whether two sets of lines charge the same tax (their amounts and registration numbers are not compared). */
export const sameTax = (a: TaxLine[], b: TaxLine[]): boolean => rates(a) === rates(b);

/** A tax as it is typed on the order and quotation forms. India has one row, whose name is the GST type. */
export type TaxRow = { name: string; rate: string; number?: string };

/** What the forms need to show the tax. Not sent to a person without the order-prices right. */
export interface OrderTaxSetup {
  india: boolean;
  /** False on an order or quotation from before W6: its GST is inside the total, so only the switch is shown. */
  extra: boolean;
  /** The order has an invoice, so its tax can't change. */
  invoiced: boolean;
  /** The kitchen's own tax, for a new one and for switching the tax on. */
  defaults: TaxRow[];
  names: string[];
  maxLines: number;
  maxRate: number;
}

export const GST_TYPE_NAMES = ["CGST + SGST", "IGST"];

export function taxRows(lines: TaxLine[], india: boolean): TaxRow[] {
  if (!india) return lines.map(({ name, rate, number }) => ({ name, rate: String(rate), ...(number ? { number } : {}) }));
  if (lines.length === 0) return [];
  return [{ name: GST_TYPE_NAMES[lines.length === 1 ? 1 : 0], rate: String(Math.round(lines.reduce((sum, line) => sum + line.rate, 0) * 1000) / 1000) }];
}

/** The typed rows as tax lines; a row without a name or a rate is not charged. */
export function typedTaxLines(rows: TaxRow[], india: boolean): TaxLine[] {
  const lines = rows.filter((row) => row.name && row.rate.trim() !== "").map((row) => ({ ...row, rate: Number(row.rate) }));
  return india ? lines.flatMap((line) => gstLines(line.rate, line.name === GST_TYPE_NAMES[1] ? "IGST" : "CGST_SGST")) : lines;
}

/** The tax fields of a submitted form; nothing when the form did not show them. */
export function taxFromForm(formData: FormData): { tax?: TaxLine[]; taxOff?: boolean } {
  const raw = formData.get("tax");
  if (typeof raw !== "string") return {};
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return {};
  }
  return { tax: parseTaxLines(value), taxOff: formData.get("taxOff") === "true" };
}
