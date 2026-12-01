import { describe, expect, it } from "vitest";
import { allowedLocales, isLocale, LANGUAGE_NAMES, LOCALES, READY } from "../index";

describe("locale registry", () => {
  it("knows the 6 languages in the plan's order", () => {
    expect(LOCALES).toEqual(["en", "te", "kn", "ta", "ml", "hi"]);
  });

  it("accepts only the 6 codes", () => {
    expect(isLocale("te")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(null)).toBe(false);
    expect(isLocale("EN")).toBe(false);
  });

  it("offers only the ready languages in production, all 6 elsewhere", () => {
    expect(READY).toEqual(["en"]);
    expect(allowedLocales(true)).toEqual(["en"]);
    expect(allowedLocales(false)).toEqual(LOCALES);
  });

  it("names each language in its own script", () => {
    expect(LANGUAGE_NAMES).toEqual({ en: "English", te: "తెలుగు", kn: "ಕನ್ನಡ", ta: "தமிழ்", ml: "മലയാളം", hi: "हिन्दी" });
  });
});
