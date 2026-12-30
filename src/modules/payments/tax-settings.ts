import "server-only";
import { checkTaxId, countryOf, formatAddress } from "@platterly/contract";
import { parseTaxLines, taxLineError, taxNamesFor, MAX_TAX_RATE, type TaxLine } from "@platterly/contract/tax";
import { prisma } from "@/lib/db";
import { getSetting, setSetting } from "@/lib/settings/settings";
import { ValidationError } from "@/lib/errors";
import { locationInUse } from "@/modules/locations/locations";
import { gstLines, GST_TYPE_NAMES, isOrderTaxValid, MAX_GST_RATE, taxRows, type OrderTaxSetup } from "@/modules/orders/order-tax";
import { getGstSettings, PaymentSettingsError } from "./payment-settings";

/** A kitchen's own tax number and rates, outside India (worldwide W6). India keeps `payments.gst` and the GSTIN on the business. */
const TAX_KEY = "payments.tax";

export type TaxSettings = { number: string; lines: TaxLine[] };

/** The kitchen's country entry (India when unknown). */
export async function countryOfKitchen(organizationId: string) {
  return countryOf((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true } })).countryCode);
}

/** `null` for a kitchen in India. */
export async function getTaxSettings(organizationId: string): Promise<TaxSettings | null> {
  const [country, stored] = await Promise.all([countryOfKitchen(organizationId), getSetting<{ number?: string; lines?: unknown }>(organizationId, TAX_KEY)]);
  if (country.code === "IN") return null;
  return { number: stored?.number ?? "", lines: taxLinesOf(stored?.lines) };
}

/** Stored tax lines without their amounts. */
export const taxLinesOf = (value: unknown): TaxLine[] => parseTaxLines(value).map(({ name, rate, number }) => ({ name, rate, ...(number ? { number } : {}) }));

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

/**
 * The address and tax number an invoice or receipt prints, saved with it: the location's own, or the kitchen's. A location without a
 * street prints the kitchen's whole address, never a mix of the two. India's number is the GSTIN, which has its own column.
 */
export async function businessOnInvoice(organizationId: string, locationId: string | null) {
  const [org, tax, location] = await Promise.all([prisma.organization.findUniqueOrThrow({ where: { id: organizationId } }), getTaxSettings(organizationId), locationInUse(organizationId, locationId)]);
  const address = location?.addressLine1
    ? { line1: location.addressLine1, city: location.city, region: location.region, postcode: location.postalCode }
    : { line1: org.addressLine1, line2: org.addressLine2, city: org.city, region: org.state, postcode: org.postalCode };
  return {
    // One line per address line abroad (the invoice page and PDF keep the breaks); India's is today's single line.
    businessAddress: formatAddress(countryOf(org.countryCode).code, address).join("\n") || null,
    businessGstNumber: (!tax && location?.taxNumber) || org.gstNumber,
    ...(tax ? { businessTaxNumber: location?.taxNumber || tax.number || null, businessTaxLabel: countryOf(org.countryCode).tax.idLabel } : {}),
    locationName: location?.name ?? null,
  };
}

/** The tax a new order or quotation starts with: its location's own lines or the kitchen's, or in India the GST when it is shown on invoices. No location means the default one. */
export async function defaultOrderTax(organizationId: string, locationId?: string | null): Promise<TaxLine[]> {
  const abroad = await getTaxSettings(organizationId);
  if (abroad) {
    const own = (await locationInUse(organizationId, locationId))?.taxLines;
    return own ? taxLinesOf(own) : abroad.lines;
  }
  const gst = await getGstSettings(organizationId);
  return gst.showOnInvoices ? gstLines(gst.rate, gst.type) : [];
}

/** Checks tax lines typed on an order or quotation and returns them as they are stored. */
async function checkedOrderTax(organizationId: string, lines: TaxLine[]): Promise<TaxLine[]> {
  const { code } = await countryOfKitchen(organizationId);
  if (!isOrderTaxValid(lines, code)) {
    const max = code === "IN" ? MAX_GST_RATE : MAX_TAX_RATE;
    throw new ValidationError(`Check the tax: use each tax name once, with a rate from 0 to ${max}.`, { key: "orders.errors.tax", params: { max } });
  }
  return lines.map(({ name, rate, number }) => ({ name, rate, ...(number ? { number } : {}) }));
}

type OrderTaxInput = { tax?: TaxLine[]; taxOff?: boolean; taxExtra?: boolean; locationId?: string | null };

/** The tax columns of a new order or quotation. `taxExtra: false` only when it copies a quotation from before W6. */
export async function newOrderTax(organizationId: string, input: OrderTaxInput) {
  const taxOff = input.taxOff ?? false;
  if (input.taxExtra === false) return { taxExtra: false, taxLines: [], taxOff };
  return { taxExtra: true, taxLines: input.tax ? await checkedOrderTax(organizationId, input.tax) : await defaultOrderTax(organizationId, input.locationId), taxOff };
}

/** The tax columns a save changes. Lines left out keep the stored ones; an order from before W6 never gets lines. */
export async function changedOrderTax(organizationId: string, before: { taxExtra: boolean; taxOff: boolean }, input: OrderTaxInput) {
  return { taxOff: input.taxOff ?? before.taxOff, ...(input.tax && before.taxExtra ? { taxLines: await checkedOrderTax(organizationId, input.tax) } : {}) };
}

/** What the order and quotation forms need to show the tax. `row` is the saved order or quotation; a new one has none. */
export async function orderTaxSetup(organizationId: string, row?: { taxExtra: boolean }, invoiced = false, locationId?: string | null): Promise<OrderTaxSetup> {
  const [country, defaults] = await Promise.all([countryOfKitchen(organizationId), defaultOrderTax(organizationId, locationId)]);
  const india = country.code === "IN";
  return {
    india,
    extra: row?.taxExtra ?? true,
    invoiced,
    defaults: taxRows(defaults, india),
    names: india ? GST_TYPE_NAMES : [...taxNamesFor(country.code).offered],
    maxLines: india ? 1 : country.tax.maxLines,
    maxRate: india ? MAX_GST_RATE : MAX_TAX_RATE,
  };
}
