import { describe, expect, it } from "vitest";
import { ALLERGENS, TREE_NUTS, clash, dietConflicts, mergeAllergens, parseAllergenSet, type Allergen, type AllergenSet } from "../src/allergens";
import { COUNTRIES_BY_CODE, COUNTRY_CODES } from "../src/country";

const set = (contains: Allergen[], mayContain: Allergen[] = []): AllergenSet => ({ contains, mayContain });
const veg = { foodType: "VEGETARIAN", onionGarlic: null } as const;
const dish = (allergens: AllergenSet, more: Partial<Parameters<typeof clash>[1]> = {}) => ({ allergens, labels: [], confirmed: true, ...veg, ...more });
const allergy = (code: Allergen) => ({ kind: "ALLERGY", code, guests: 3 }) as const;

describe("mergeAllergens", () => {
  it("joins without repeats, in the list's own order", () => {
    expect(mergeAllergens(set(["MILK", "CELERY"]), set(["MILK", "EGG"], ["WALNUT"]))).toEqual(set(["CELERY", "EGG", "MILK"], ["WALNUT"]));
    expect(mergeAllergens()).toEqual(set([]));
  });

  it("contains wins over may contain", () => {
    expect(mergeAllergens(set([], ["MILK", "SOY"]), set(["MILK"]))).toEqual(set(["MILK"], ["SOY"]));
  });
});

describe("parseAllergenSet", () => {
  it("reads a set and tidies it", () => {
    expect(parseAllergenSet({ contains: ["MILK", "MILK"], mayContain: ["MILK", "SOY"] })).toEqual(set(["MILK"], ["SOY"]));
    expect(parseAllergenSet({ contains: [], mayContain: [] })).toEqual(set([]));
  });

  it("is null, never an empty list, for anything it cannot read in full", () => {
    for (const bad of [null, undefined, "MILK", [], {}, { contains: ["MILK"] }, { contains: "MILK", mayContain: [] }, { contains: ["PLUTONIUM"], mayContain: [] }, { contains: [], mayContain: [1] }]) expect(parseAllergenSet(bad)).toBeNull();
  });
});

describe("dietConflicts", () => {
  const none = { allergens: [], nonVeg: false, onionGarlic: false };

  it("vegan clashes with every animal allergen the dish contains, not with traces", () => {
    for (const code of ["MILK", "EGG", "FISH", "CRUSTACEAN", "MOLLUSC"] as const) {
      expect(dietConflicts("VEGAN", set([code]), veg).allergens).toEqual([code]);
      expect(dietConflicts("VEGAN", set([], [code]), veg)).toEqual(none);
    }
    expect(dietConflicts("VEGETARIAN", set(["MILK", "EGG"]), veg)).toEqual(none);
    expect(dietConflicts("VEGETARIAN", set(["FISH"]), veg).allergens).toEqual(["FISH"]);
  });

  it("the three free-from labels clash with traces too", () => {
    for (const code of ["WHEAT", "RYE", "BARLEY", "OATS"] as const) {
      expect(dietConflicts("GLUTEN_FREE", set([code]), veg).allergens).toEqual([code]);
      expect(dietConflicts("GLUTEN_FREE", set([], [code]), veg).allergens).toEqual([code]);
    }
    for (const code of ["PEANUT", "TREE_NUT", ...TREE_NUTS] as const) expect(dietConflicts("NUT_FREE", set([], [code]), veg).allergens).toEqual([code]);
    expect(dietConflicts("DAIRY_FREE", set([], ["MILK"]), veg).allergens).toEqual(["MILK"]);
    expect(dietConflicts("GLUTEN_FREE", set(["MILK"]), veg)).toEqual(none);
  });

  it("knows Non-Veg and onion and garlic", () => {
    const meat = { foodType: "NON_VEGETARIAN", onionGarlic: "WITH_ONION_GARLIC" } as const;
    for (const diet of ["VEGETARIAN", "VEGAN", "JAIN"] as const) expect(dietConflicts(diet, set([]), meat).nonVeg).toBe(true);
    expect(dietConflicts("HALAL", set([]), meat)).toEqual(none);
    expect(dietConflicts("JAIN", set([]), { ...veg, onionGarlic: "WITH_ONION_GARLIC" })).toEqual({ ...none, onionGarlic: true });
    expect(dietConflicts("VEGAN", set([]), { ...veg, onionGarlic: "WITH_ONION_GARLIC" })).toEqual(none);
  });
});

describe("clash", () => {
  it("an allergy: contains, may contain, not confirmed, nothing known", () => {
    expect(clash(allergy("PEANUT"), dish(set(["PEANUT"])))).toBe("CONTAINS");
    expect(clash(allergy("PEANUT"), dish(set([], ["PEANUT"])))).toBe("MAY_CONTAIN");
    expect(clash(allergy("PEANUT"), dish(set(["MILK"])))).toBeNull();
    expect(clash(allergy("PEANUT"), dish(set(["MILK"]), { confirmed: false }))).toBe("NOT_CONFIRMED");
    expect(clash(allergy("PEANUT"), dish(set(["PEANUT"]), { confirmed: false }))).toBe("CONTAINS");
  });

  it("a nut of unknown kind clashes with every tree nut, both ways, and one nut not with another", () => {
    for (const nut of TREE_NUTS) {
      expect(clash(allergy(nut), dish(set(["TREE_NUT"])))).toBe("CONTAINS");
      expect(clash(allergy("TREE_NUT"), dish(set([], [nut])))).toBe("MAY_CONTAIN");
    }
    expect(clash(allergy("ALMOND"), dish(set(["CASHEW"])))).toBeNull();
    expect(clash(allergy("PEANUT"), dish(set(["TREE_NUT"])))).toBeNull();
  });

  it("a diet: suits only when marked, confirmed and not contradicted", () => {
    const vegan = { kind: "DIET", code: "VEGAN", guests: 5 } as const;
    const glutenFree = { kind: "DIET", code: "GLUTEN_FREE", guests: 1 } as const;
    expect(clash(vegan, dish(set([]), { labels: ["VEGAN"] }))).toBeNull();
    expect(clash(vegan, dish(set([])))).toBe("NOT_MARKED");
    expect(clash(vegan, dish(set([]), { labels: ["VEGAN"], confirmed: false }))).toBe("NOT_CONFIRMED");
    expect(clash(vegan, dish(set(["MILK"]), { labels: ["VEGAN"] }))).toBe("CONTAINS");
    expect(clash(vegan, dish(set([]), { labels: ["VEGAN"], foodType: "NON_VEGETARIAN" }))).toBe("NOT_MARKED");
    expect(clash(glutenFree, dish(set([], ["OATS"]), { labels: ["GLUTEN_FREE"] }))).toBe("MAY_CONTAIN");
  });
});

describe("country lists", () => {
  it("hold known codes once, and always the nut of unknown kind", () => {
    expect(ALLERGENS).toHaveLength(26);
    for (const code of COUNTRY_CODES) {
      const list = COUNTRIES_BY_CODE[code].allergens;
      expect(new Set(list).size, code).toBe(list.length);
      for (const a of list) expect(ALLERGENS, code).toContain(a);
      expect(list, code).toContain("TREE_NUT");
    }
  });

  it("leave out only what each regulator leaves out", () => {
    const missing = Object.fromEntries(COUNTRY_CODES.map((code) => [code, ALLERGENS.filter((a) => !COUNTRIES_BY_CODE[code].allergens.includes(a))]));
    expect(missing).toEqual({
      IN: ["CELERY", "LUPIN", "MOLLUSC", "MUSTARD", "SESAME"],
      US: ["CELERY", "LUPIN", "MOLLUSC", "MUSTARD", "SULPHITE", "RYE", "BARLEY", "OATS"],
      GB: ["PINE_NUT"],
      CA: ["CELERY", "LUPIN"],
      AU: ["CELERY", "MUSTARD"],
    });
  });
});
