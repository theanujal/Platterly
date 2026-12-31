import { describe, it, expect } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { parseAllergenSet } from "@platterly/contract/allergens";
import { INGREDIENT_SEED, SUGGESTED_NAMES } from "../catalog/ingredient-data";
import { CATEGORY_OPTIONS, UNIT_OPTIONS, ingredientImage } from "../options";

describe("Platterly ingredient catalog data", () => {
  it("lists every ingredient once (names are unique, ignoring case)", () => {
    const names = INGREDIENT_SEED.map((i) => i.name.toLowerCase());
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });

  it("uses only the categories and units the Inventory form offers", () => {
    const units = new Set<string>(UNIT_OPTIONS.map((u) => u.value));
    for (const item of INGREDIENT_SEED) {
      expect(item.name.trim()).toBe(item.name);
      expect(CATEGORY_OPTIONS, item.name).toContain(item.categoryName);
      expect(units.has(item.unit), `${item.name}: ${item.unit}`).toBe(true);
    }
  });

  it("covers the ingredient groups AJ named", () => {
    const names = INGREDIENT_SEED.map((i) => i.name);
    for (const wanted of ["Basmati Rice", "Paneer", "Wheat Flour (Atta)", "Sunflower Oil", "Turmeric Powder", "Onion", "Milk (Full Cream)"]) {
      expect(names).toContain(wanted);
    }
  });

  // W6b: a misspelled name or code would silently lose a suggestion.
  it("suggests allergens only with known codes and for ingredients in the list", () => {
    const names = new Set(INGREDIENT_SEED.map((i) => i.name));
    expect(SUGGESTED_NAMES.filter((n) => !names.has(n))).toEqual([]);
    const suggested = INGREDIENT_SEED.filter((i) => i.allergens);
    for (const item of suggested) {
      const parsed = parseAllergenSet(item.allergens);
      // Every code survives parsing (none misspelled), and a suggestion says something.
      expect([parsed?.contains.length, parsed?.mayContain.length], item.name).toEqual([item.allergens!.contains.length, item.allergens!.mayContain.length]);
      expect(item.allergens!.contains.length + item.allergens!.mayContain.length, item.name).toBeGreaterThan(0);
    }
    console.log(`Allergen suggestions: ${suggested.length} of ${INGREDIENT_SEED.length} ingredients.`);
    expect(suggested).toHaveLength(new Set(SUGGESTED_NAMES).size);
  });

  // Sharath's review, 2026-12-31 (sharat-docs/allergen-suggestions-review.md): the "look twice" picks, brand-dependent items as
  // "may contain", highly refined oils left without a suggestion.
  it("carries the reviewed suggestions", () => {
    const of = (name: string) => INGREDIENT_SEED.find((i) => i.name === name)?.allergens ?? null;
    expect(of("Soy Sauce")).toEqual({ contains: ["WHEAT", "SOY"], mayContain: [] });
    expect(of("Whipping Cream")).toEqual({ contains: [], mayContain: ["MILK"] });
    expect(of("Badam Milk Mix")).toEqual({ contains: ["ALMOND"], mayContain: ["MILK"] });
    expect(of("Vermicelli (Semiya)")).toEqual({ contains: ["WHEAT"], mayContain: [] });
    expect(of("Multigrain Atta")).toEqual({ contains: ["WHEAT"], mayContain: ["BARLEY", "OATS", "SOY"] });
    for (const bread of ["Sandwich Bread", "Pav", "Burger Buns", "Pizza Base"]) expect(of(bread), bread).toEqual({ contains: ["WHEAT"], mayContain: ["MILK", "SESAME", "SOY"] });
    expect(of("Garam Masala")).toEqual({ contains: [], mayContain: ["CELERY", "MUSTARD", "WHEAT"] });
    expect(of("Mayonnaise")).toEqual({ contains: [], mayContain: ["EGG", "MILK", "MUSTARD", "SOY"] });
    expect(of("Raisins (Kishmish)")).toEqual({ contains: [], mayContain: ["SULPHITE"] });
    expect(of("Vanaspati")).toBeNull();
    expect(of("Refined Oil")).toBeNull();
  });

  it("has an illustration file for every category", () => {
    for (const category of CATEGORY_OPTIONS) {
      expect(existsSync(path.join(process.cwd(), "public", ingredientImage(category))), category).toBe(true);
    }
  });
});
