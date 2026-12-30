"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getSetting, setSetting } from "@/lib/settings/settings";
import { TIME_ZONE_SETTING_KEY, isValidTimeZone } from "@/lib/time/timezone";
import { prisma } from "@/lib/db";
import { getKitchenUnits } from "@/lib/units/kitchen-units";
import { isCountryCode } from "@platterly/contract/country";
import { userMessage } from "@/lib/errors";
import { changeCountry } from "@/modules/tenants/country-change";
import { CURRENCY_PREFERENCES_KEY, DEFAULT_CURRENCY_PREFERENCES, MEASUREMENT_OPTIONS, type CurrencyPreferences } from "./types";

export type ActionResult = { ok: true } | { ok: false; error: string };

/**
 * The currency and its symbol come from the kitchen (W4); a `symbol` stored by the older form is ignored.
 * Chunk 5 Group 5.1 — display/formatting only, confirmed judgment call: no
 * second tax regime, India GST stays the only real tax engine. Nothing else
 * reads this yet; later chunks rendering money can look it up when they
 * exist. First real caller of `TenantSetting` (Chunk 2 scaffold, zero
 * callers until now).
 */
export async function getCurrencyPreferencesAction(): Promise<CurrencyPreferences> {
  const { organizationId } = await requireActiveOrganization();
  const stored = await getSetting<CurrencyPreferences>(organizationId, CURRENCY_PREFERENCES_KEY);
  return stored ?? DEFAULT_CURRENCY_PREFERENCES;
}

export async function updateCurrencyPreferencesAction(formData: FormData): Promise<ActionResult> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["edit"] }, organizationId);

  const decimalPlaces = Number(formData.get("decimalPlaces"));
  const roundingModeRaw = String(formData.get("roundingMode") ?? "none");
  const ROUNDING_MODES = ["none", "nearest_1", "nearest_5", "nearest_10"] as const;
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 4) {
    return { ok: false, error: "Decimal places must be a whole number between 0 and 4." };
  }
  if (!ROUNDING_MODES.includes(roundingModeRaw as (typeof ROUNDING_MODES)[number])) {
    return { ok: false, error: "Invalid rounding mode." };
  }
  const roundingMode = roundingModeRaw as (typeof ROUNDING_MODES)[number];

  await setSetting(organizationId, CURRENCY_PREFERENCES_KEY, {
    decimalPlaces,
    roundingMode,
  } satisfies CurrencyPreferences);

  revalidatePath("/settings/account/currency-preferences");
  return { ok: true };
}

export async function updateTimeZoneAction(formData: FormData): Promise<ActionResult> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["edit"] }, organizationId);

  const timeZone = String(formData.get("timeZone") ?? "");
  if (!isValidTimeZone(timeZone)) return { ok: false, error: "Pick a valid time zone." };

  await setSetting(organizationId, TIME_ZONE_SETTING_KEY, timeZone);
  revalidatePath("/settings/account/currency-preferences");
  return { ok: true };
}

/** The kitchen's country (W7 decision 3): the owner only, and only until an invoice or a country-sized unit locks it. */
export async function updateCountryAction(formData: FormData): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["edit"] }, organizationId);

  const code = formData.get("country");
  if (!isCountryCode(code)) return { ok: false, error: "Pick a country." };
  try {
    await changeCountry(organizationId, code, session.user.id);
  } catch (error) {
    return { ok: false, error: userMessage(error) };
  }
  revalidatePath("/", "layout"); // currency, zone and units reach every page through the layout
  return { ok: true };
}

/** Which units are listed first and suggested (W5). It converts no item. India has one system, so it cannot be changed there. */
export async function updateMeasurementSystemAction(formData: FormData): Promise<ActionResult> {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ settings: ["edit"] }, organizationId);

  const measurementSystem = MEASUREMENT_OPTIONS.find((o) => o.value === formData.get("measurementSystem"))?.value;
  if (!measurementSystem) return { ok: false, error: "Pick a measurement system." };
  if ((await getKitchenUnits(organizationId)).countryCode === "IN") return { ok: false, error: "The measurement system can't be changed for a business in India." };

  await prisma.organization.update({ where: { id: organizationId }, data: { measurementSystem } });
  revalidatePath("/", "layout"); // the app layout hands the units to every page
  return { ok: true };
}
