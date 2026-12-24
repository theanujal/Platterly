import "server-only";
import { cache } from "react";
import { kitchenUnits, type KitchenUnits } from "@platterly/contract/units";
import { prisma } from "@/lib/db";

/** The kitchen's country and measurement system (W5), once per request. India for a missing kitchen. */
export const getKitchenUnits = cache(async (organizationId: string): Promise<KitchenUnits> => {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { countryCode: true, measurementSystem: true } });
  return kitchenUnits(org ?? {});
});
