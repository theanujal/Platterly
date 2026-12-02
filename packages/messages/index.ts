/** The Caterly interface languages (mobile + languages plan, Part B), English first: it is the source catalog and the fallback. */
export const LOCALES = ["en", "te", "kn", "ta", "ml", "hi"] as const;
export type Locale = (typeof LOCALES)[number];

/** Each language in its own script, as the language menu lists it. */
export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", te: "తెలుగు", kn: "ಕನ್ನಡ", ta: "தமிழ்", ml: "മലയാളം", hi: "हिन्दी" };

/** Languages live kitchens may pick: one joins once its catalog is reviewed and `check:messages` shows no missing keys for it. */
export const READY: readonly Locale[] = ["en"];

export const isLocale = (value: unknown): value is Locale => (LOCALES as readonly unknown[]).includes(value);

/** Production offers only the ready languages; dev and tests offer all 6 so unfinished ones can be checked. */
export const allowedLocales = (production: boolean): readonly Locale[] => (production ? READY : LOCALES);

export type Tree = { [key: string]: string | Tree };

/** `base` with every message `over` has laid on top, so a key a translation lacks still has its English text (web and app). */
export function overlay(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const below = out[key];
    out[key] = typeof value === "object" && typeof below === "object" ? overlay(below, value) : value;
  }
  return out;
}
