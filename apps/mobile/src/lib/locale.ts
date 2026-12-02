import type { Locale } from "../../../../packages/messages/index";

/**
 * The app's language (languages plan, Part B, L3; Sharath 2026-12-02): the person's saved pick (`User.locale`, shared with the web), else the
 * phone's first language Caterly has, else English. Only `allowed` languages are returned, so a release build stays English until one is ready.
 */
export function pickLocale(saved: string | null | undefined, phone: readonly (string | null)[], allowed: readonly Locale[]): Locale {
  return [saved, ...phone].find((l): l is Locale => allowed.includes(l as Locale)) ?? "en";
}
