import "server-only";
import { COUNTRIES_BY_CODE, type CountryCode } from "@platterly/contract";
import { audit } from "@/lib/audit/audit";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { TIME_ZONE_SETTING_KEY } from "@/lib/time/timezone";

/**
 * Worldwide W7 Task 2 (decision 3): the owner changes the kitchen's country in Settings until something ties the kitchen to it.
 * An invoice ties it to its currency; a stock item or recipe line in a unit whose size depends on the country (a US pint is 473 ml,
 * a UK pint 568 ml: MILLILITRES in packages/contract/src/units.ts) ties it to the country. Pounds and ounces weigh the same everywhere.
 */
const COUNTRY_SIZED_UNITS = ["gallon", "quart", "pint", "cup", "fl oz", "tbsp", "tsp"];

export type CountryLock = "invoice" | "customary-unit";

export const COUNTRY_LOCK_REASON: Record<CountryLock, string> = {
  invoice: "Locked because the business already has an invoice in its currency.",
  "customary-unit": "Locked because a stock item or recipe uses cups, pints or other units whose size depends on the country.",
};

export async function countryLock(organizationId: string): Promise<CountryLock | null> {
  const [invoices, items, lines] = await Promise.all([
    prisma.invoice.count({ where: { organizationId } }),
    prisma.inventory.count({ where: { organizationId, unit: { in: COUNTRY_SIZED_UNITS } } }),
    prisma.recipeIngredient.count({ where: { recipe: { organizationId }, enteredUnit: { in: COUNTRY_SIZED_UNITS } } }),
  ]);
  if (invoices) return "invoice";
  return items || lines ? "customary-unit" : null;
}

/** Moves the kitchen to another country: its currency, first time zone and measurement system come with it. Only the kitchen's owner. */
export async function changeCountry(organizationId: string, code: CountryCode, actorId: string): Promise<void> {
  const owner = await prisma.member.findFirst({ where: { organizationId, userId: actorId, role: "owner", disabledAt: null }, select: { id: true } });
  if (!owner) throw new ValidationError("Only the business owner can change the country.");
  const lock = await countryLock(organizationId);
  if (lock) throw new ValidationError(COUNTRY_LOCK_REASON[lock]);

  const country = COUNTRIES_BY_CODE[code];
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { countryCode: true, currency: true, measurementSystem: true } });
  const before = { ...org, timeZone: await getTenantTimeZone(organizationId) };
  const after = { countryCode: country.code, currency: country.currency, measurementSystem: country.measurementSystem, timeZone: country.timeZones[0] };
  await prisma.$transaction(async (tx) => {
    await tx.organization.update({ where: { id: organizationId }, data: { countryCode: after.countryCode, currency: after.currency, measurementSystem: after.measurementSystem } });
    await tx.tenantSetting.upsert({
      where: { organizationId_key: { organizationId, key: TIME_ZONE_SETTING_KEY } },
      create: { organizationId, key: TIME_ZONE_SETTING_KEY, value: after.timeZone },
      update: { value: after.timeZone },
    });
    await audit({ organizationId, actorUserId: actorId, action: "tenant.country_changed", recordType: "Organization", recordId: organizationId, before, after }, tx);
  });
}
