import "server-only";
import { cache } from "react";
import { kitchenMoney, type KitchenMoney } from "@platterly/contract/money";
import { prisma } from "@/lib/db";

/**
 * The kitchen's currency and number locale (W4), once per request. India for a missing kitchen. A saved document prints in its own
 * `currency` column instead (W4 Task 3); this is for everything not tied to one document.
 */
export const getKitchenMoney = cache(async (organizationId: string): Promise<KitchenMoney> => {
  const org = await prisma.organization.findUnique({ where: { id: organizationId }, select: { countryCode: true, currency: true } });
  return kitchenMoney(org ?? {});
});
