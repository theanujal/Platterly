import "server-only";
import { checkTaxId, countryOf } from "@platterly/contract";
import { taxLineError, type TaxLine } from "@platterly/contract/tax";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import { ValidationError } from "@/lib/errors";
import { checkName, checkText } from "@/lib/validation";
import { getSetting, setSetting } from "@/lib/settings/settings";
import { assertMultiLocationPlan, hasMultiLocationPlan } from "@/modules/subscriptions/limits";

/**
 * Chunk 23 — multiple locations. A location is a `Kitchen` row under one default Branch; the Store level
 * is not used yet. A kitchen opts in under Settings -> Kitchen Rules, and only if its plan includes the feature.
 */
export const MULTI_LOCATION_KEY = "multiLocationEnabled";

export interface LocationSettings {
  /** The plan includes multiple locations. */
  planAllows: boolean;
  /** The kitchen switched it on AND the plan still allows it. Everything location-related checks this one. */
  enabled: boolean;
}

export async function getLocationSettings(organizationId: string): Promise<LocationSettings> {
  const [planAllows, stored] = await Promise.all([hasMultiLocationPlan(organizationId), getSetting<boolean>(organizationId, MULTI_LOCATION_KEY)]);
  return { planAllows, enabled: planAllows && stored === true };
}

export async function isMultiLocationEnabled(organizationId: string): Promise<boolean> {
  return (await getLocationSettings(organizationId)).enabled;
}

/** The default branch and a default "Main" location, created once when a kitchen first switches locations on. */
export async function ensureDefaultLocation(organizationId: string) {
  return prisma.$transaction(async (tx) => {
    let branch = await tx.branch.findFirst({ where: { organizationId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
    if (!branch) branch = await tx.branch.create({ data: { organizationId, name: "Main branch", isDefault: true } });
    const existing = await tx.kitchen.findFirst({ where: { organizationId }, orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] });
    if (existing) return existing;
    return tx.kitchen.create({ data: { organizationId, branchId: branch.id, name: "Main", isDefault: true } });
  });
}

export async function setMultiLocationEnabled(organizationId: string, enabled: boolean, actorUserId: string) {
  if (enabled) {
    await assertMultiLocationPlan(organizationId);
    await ensureDefaultLocation(organizationId);
  }
  await setSetting(organizationId, MULTI_LOCATION_KEY, enabled);
  await audit({ organizationId, actorUserId, action: "locations.toggle", recordType: "Organization", recordId: organizationId, after: { enabled } });
}

export async function listLocations(organizationId: string) {
  return prisma.kitchen.findMany({ where: { organizationId }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] });
}

async function assertEnabled(organizationId: string) {
  if (!(await isMultiLocationEnabled(organizationId))) throw new ValidationError("Switch on multiple locations first.");
}

async function assertNameFree(organizationId: string, name: string, exceptId?: string) {
  const clash = await prisma.kitchen.findFirst({ where: { organizationId, name: { equals: name, mode: "insensitive" }, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
  if (clash) throw new ValidationError("You already have a location with that name.");
}

export async function addLocation(organizationId: string, rawName: string, actorUserId: string) {
  await assertEnabled(organizationId);
  const name = checkName(rawName, "location name", 80);
  await assertNameFree(organizationId, name);
  const main = await ensureDefaultLocation(organizationId);
  const location = await prisma.kitchen.create({ data: { organizationId, branchId: main.branchId, name } });
  await audit({ organizationId, actorUserId, action: "locations.add", recordType: "Kitchen", recordId: location.id, after: { name } });
  return location;
}

export async function renameLocation(organizationId: string, id: string, rawName: string, actorUserId: string) {
  await assertEnabled(organizationId);
  const name = checkName(rawName, "location name", 80);
  const before = await prisma.kitchen.findFirst({ where: { id, organizationId } });
  if (!before) throw new ValidationError("That location doesn't exist.");
  await assertNameFree(organizationId, name, id);
  const location = await prisma.kitchen.update({ where: { id }, data: { name } });
  await audit({ organizationId, actorUserId, action: "locations.rename", recordType: "Kitchen", recordId: id, before: { name: before.name }, after: { name } });
  return location;
}

/** A location's own address and tax (W6 Task 7). A field left empty means the kitchen's own; `taxLines: []` is no tax there. */
export interface LocationDetails {
  addressLine1: string;
  city: string;
  region: string;
  postalCode: string;
  taxNumber: string;
  /** null = the kitchen's own rates. */
  taxLines: TaxLine[] | null;
}

export async function updateLocationDetails(organizationId: string, id: string, input: LocationDetails, actorUserId: string) {
  await assertEnabled(organizationId);
  const before = await prisma.kitchen.findFirst({ where: { id, organizationId } });
  if (!before) throw new ValidationError("That location doesn't exist.");
  const country = countryOf((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true } })).countryCode);
  const { label, list } = country.regions;
  const text = (value: string, field: string, max: number) => {
    checkText(value, field, max);
    return value.trim() || null;
  };
  const address = { addressLine1: text(input.addressLine1, "address", 200), city: text(input.city, "city", 100), region: text(input.region, label, 100), postalCode: text(input.postalCode, country.postcodeLabel, 20) };
  if (address.region && list.length > 0 && !list.some((r) => r.name === address.region)) throw new ValidationError(`${label}: choose one from the list.`);
  const taxNumber = input.taxNumber.trim() || null;
  if (taxNumber && !checkTaxId(country.code, taxNumber)) throw new ValidationError(`That ${country.tax.idLabel} doesn't look right.`);
  if (input.taxLines && country.code === "IN") throw new ValidationError("Kitchens in India use the GST settings.");
  const taxLines = input.taxLines?.map(({ name, rate, number }) => ({ name, rate, ...(number?.trim() ? { number: number.trim() } : {}) })) ?? null;
  const problem = taxLines && taxLineError(taxLines, country.code);
  if (problem) throw new ValidationError(problem);
  const data = { ...address, taxNumber: country.code === "IN" ? (taxNumber?.toUpperCase() ?? null) : taxNumber };
  const location = await prisma.kitchen.update({ where: { id }, data: { ...data, taxLines: taxLines ?? Prisma.DbNull } });
  const { addressLine1, city, region, postalCode } = before;
  await audit({ organizationId, actorUserId, action: "locations.details", recordType: "Kitchen", recordId: id, before: { addressLine1, city, region, postalCode, taxNumber: before.taxNumber, taxLines: before.taxLines }, after: { ...data, taxLines } });
  return location;
}

/** The location whose address and tax apply: the given one, or the default. `null` while multiple locations are off, so its values are ignored. */
export async function locationInUse(organizationId: string, locationId?: string | null) {
  if (!(await isMultiLocationEnabled(organizationId))) return null;
  if (!locationId) return (await listLocations(organizationId))[0] ?? null;
  const location = await prisma.kitchen.findFirst({ where: { id: locationId, organizationId } });
  if (!location) throw new ValidationError("That location doesn't exist.");
  return location;
}

/** Where an order is: the location of its event. */
export async function orderLocationId(orderId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<string | null> {
  return (await db.event.findFirst({ where: { orderId }, orderBy: { createdAt: "asc" }, select: { assignedKitchenId: true } }))?.assignedKitchenId ?? null;
}

export async function makeDefaultLocation(organizationId: string, id: string, actorUserId: string) {
  await assertEnabled(organizationId);
  const target = await prisma.kitchen.findFirst({ where: { id, organizationId } });
  if (!target) throw new ValidationError("That location doesn't exist.");
  await prisma.$transaction([
    prisma.kitchen.updateMany({ where: { organizationId, isDefault: true }, data: { isDefault: false } }),
    prisma.kitchen.update({ where: { id }, data: { isDefault: true } }),
  ]);
  await audit({ organizationId, actorUserId, action: "locations.make_default", recordType: "Kitchen", recordId: id });
}

/** Events, inventory items and team members at a deleted location are not deleted, they become unassigned (SetNull). */
export async function deleteLocation(organizationId: string, id: string, actorUserId: string) {
  await assertEnabled(organizationId);
  const target = await prisma.kitchen.findFirst({ where: { id, organizationId } });
  if (!target) throw new ValidationError("That location doesn't exist.");
  if (target.isDefault) throw new ValidationError("Make another location the default before deleting this one.");
  await prisma.kitchen.delete({ where: { id } });
  await audit({ organizationId, actorUserId, action: "locations.delete", recordType: "Kitchen", recordId: id, before: { name: target.name } });
}
