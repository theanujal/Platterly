import "server-only";
import { checkTaxId, countryOf } from "@platterly/contract";
import { parseTaxLines, taxLineError, type TaxLine } from "@platterly/contract/tax";
import { prisma } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings/settings";
import { PaymentSettingsError } from "./payment-settings";

/** A kitchen's own tax number and rates, outside India (worldwide W6). India keeps `payments.gst` and the GSTIN on the business. */
const TAX_KEY = "payments.tax";

export type TaxSettings = { number: string; lines: TaxLine[] };

async function countryOfKitchen(organizationId: string) {
  return countryOf((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true } })).countryCode);
}

/** `null` for a kitchen in India. */
export async function getTaxSettings(organizationId: string): Promise<TaxSettings | null> {
  const [country, stored] = await Promise.all([countryOfKitchen(organizationId), getSetting<{ number?: string; lines?: unknown }>(organizationId, TAX_KEY)]);
  if (country.code === "IN") return null;
  return { number: stored?.number ?? "", lines: parseTaxLines(stored?.lines).map(({ name, rate, number }) => ({ name, rate, ...(number ? { number } : {}) })) };
}

export async function saveTaxSettings(organizationId: string, input: TaxSettings): Promise<void> {
  const country = await countryOfKitchen(organizationId);
  if (country.code === "IN") throw new PaymentSettingsError("Kitchens in India use the GST settings.");
  const number = input.number.trim();
  if (!checkTaxId(country.code, number)) throw new PaymentSettingsError(`That ${country.tax.idLabel} doesn't look right.`);
  const lines = input.lines.map(({ name, rate, number: own }) => ({ name, rate, ...(own?.trim() ? { number: own.trim() } : {}) }));
  const problem = taxLineError(lines, country.code);
  if (problem) throw new PaymentSettingsError(problem);
  await setSetting(organizationId, TAX_KEY, { number, lines } satisfies TaxSettings);
}
