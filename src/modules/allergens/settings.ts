import "server-only";
import { audit } from "@/lib/audit/audit";
import { ValidationError } from "@/lib/errors";
import { getSetting, setSetting } from "@/lib/settings/settings";
import { getKitchenUnits } from "@/lib/units/kitchen-units";

const ALLERGENS_KEY = "allergensEnabled";

/** Whether this kitchen works with allergens and diets (W6b): always abroad, and in India once it turns the switch on in Kitchen Rules. */
export async function allergensOn(organizationId: string): Promise<boolean> {
  if ((await getKitchenUnits(organizationId)).countryCode !== "IN") return true;
  return (await getSetting<boolean>(organizationId, ALLERGENS_KEY)) === true;
}

/** India's switch. Turning it off hides everything and deletes nothing. */
export async function setAllergensOn(organizationId: string, enabled: boolean, actorUserId: string) {
  if ((await getKitchenUnits(organizationId)).countryCode !== "IN") throw new ValidationError("Allergens and diets are always on in your country.");
  const before = await allergensOn(organizationId);
  if (before === enabled) return;
  await setSetting(organizationId, ALLERGENS_KEY, enabled);
  await audit({ organizationId, actorUserId, action: "allergens.toggle", recordType: "Organization", recordId: organizationId, before: { enabled: before }, after: { enabled } });
}
