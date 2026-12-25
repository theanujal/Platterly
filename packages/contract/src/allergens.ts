/**
 * Allergens, dietary labels and the clash check (worldwide step W6b). Client-safe: no imports, so client components reach it through
 * the subpath alias `@platterly/contract/allergens`, never the package index. Which allergens a country's form offers first is in ./country.
 * Plan: sharat-docs/plans/2026-12-25-worldwide-w6b-allergens.md.
 *
 * The kitchen declares and confirms; nothing here may be shown as "free from" or "safe". Unknown is never the same as "contains nothing".
 */

// Gluten-free, checked 2026-12-25. The label is the kitchen's own claim; these rules only decide when the app must refuse it.
// UK, no gluten-free claim where cross-contamination cannot be removed (so "may contain" blocks the label too), oats are a gluten cereal:
//   https://www.gov.uk/government/publications/allergen-guidance-for-food-businesses/allergen-guidance-for-food-businesses
// Canada, wheat, oats, barley, rye and triticale; specially produced oats may be allowed:
//   https://inspection.canada.ca/en/food-labels/labelling/industry/allergens-and-gluten
// US, wheat, rye and barley, below 20 ppm, oats not named: https://www.law.cornell.edu/cfr/text/21/101.91
// Australia, no detectable gluten and no oats (search extract of older FSANZ papers, current text not opened).
// The strictest reading is used everywhere: all four cereals block the label.

export const TREE_NUTS = ["ALMOND", "BRAZIL_NUT", "CASHEW", "HAZELNUT", "MACADAMIA", "PECAN", "PINE_NUT", "PISTACHIO", "WALNUT"] as const;
export const GLUTEN_CEREALS = ["WHEAT", "RYE", "BARLEY", "OATS"] as const;

/** Spelt, triticale and other wheats are WHEAT. TREE_NUT is a nut whose kind is not known. */
export const ALLERGENS = [
  "CELERY", "CRUSTACEAN", "EGG", "FISH", "LUPIN", "MILK", "MOLLUSC", "MUSTARD", "PEANUT", "SESAME", "SOY", "SULPHITE",
  ...GLUTEN_CEREALS,
  ...TREE_NUTS,
  "TREE_NUT",
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export const DIETS = ["VEGETARIAN", "VEGAN", "GLUTEN_FREE", "DAIRY_FREE", "NUT_FREE", "HALAL", "KOSHER", "JAIN"] as const;
export type Diet = (typeof DIETS)[number];

export type AllergenSet = { contains: Allergen[]; mayContain: Allergen[] };

/** What a dish says about itself outside its allergens (the catering FoodType and MenuItemOnionGarlic). */
export type DishFacts = { foodType: "VEGETARIAN" | "NON_VEGETARIAN" | null; onionGarlic: "WITH_ONION_GARLIC" | "WITHOUT_ONION_GARLIC" | null };

type Need = { guests: number; note?: string };
export type GuestNeed = Need & ({ kind: "ALLERGY"; code: Allergen } | { kind: "DIET"; code: Diet } | { kind: "OTHER"; text: string });

/** Several lists as one, in the order of ALLERGENS. "Contains" wins over "may contain". */
export function mergeAllergens(...sets: readonly AllergenSet[]): AllergenSet {
  const contains = new Set(sets.flatMap((s) => s.contains));
  const mayContain = new Set(sets.flatMap((s) => s.mayContain));
  return { contains: ALLERGENS.filter((a) => contains.has(a)), mayContain: ALLERGENS.filter((a) => mayContain.has(a) && !contains.has(a)) };
}

const isAllergenList = (value: unknown): value is Allergen[] => Array.isArray(value) && value.every((a) => (ALLERGENS as readonly unknown[]).includes(a));

/** Reads a form or a JSON column. Null when any part is missing or unknown: treat it as "not checked", because dropping one code would hide an allergen. */
export function parseAllergenSet(value: unknown): AllergenSet | null {
  if (typeof value !== "object" || value === null) return null;
  const { contains, mayContain } = value as Record<string, unknown>;
  return isAllergenList(contains) && isAllergenList(mayContain) ? mergeAllergens({ contains, mayContain }) : null;
}

/** What each diet rules out. `traces`: a "free" label is also untrue when the dish may contain it. */
const DIET_RULES: Record<Diet, { without: readonly Allergen[]; traces?: true; noMeat?: true; noOnionGarlic?: true }> = {
  VEGETARIAN: { without: ["CRUSTACEAN", "FISH", "MOLLUSC"], noMeat: true },
  VEGAN: { without: ["CRUSTACEAN", "EGG", "FISH", "MILK", "MOLLUSC"], noMeat: true },
  GLUTEN_FREE: { without: GLUTEN_CEREALS, traces: true },
  DAIRY_FREE: { without: ["MILK"], traces: true },
  NUT_FREE: { without: ["PEANUT", ...TREE_NUTS, "TREE_NUT"], traces: true },
  HALAL: { without: [] },
  KOSHER: { without: ["CRUSTACEAN", "MOLLUSC"] },
  JAIN: { without: ["CRUSTACEAN", "EGG", "FISH", "MOLLUSC"], noMeat: true, noOnionGarlic: true },
};

/** What makes a dietary label untrue for a dish. All empty or false = nothing known against it, which is not proof that it is true. */
export function dietConflicts(diet: Diet, set: AllergenSet, dish: DishFacts): { allergens: Allergen[]; nonVeg: boolean; onionGarlic: boolean } {
  const rule = DIET_RULES[diet];
  const present = rule.traces ? [...set.contains, ...set.mayContain] : set.contains;
  return {
    allergens: ALLERGENS.filter((a) => rule.without.includes(a) && present.includes(a)),
    nonVeg: rule.noMeat === true && dish.foodType === "NON_VEGETARIAN",
    onionGarlic: rule.noOnionGarlic === true && dish.onionGarlic === "WITH_ONION_GARLIC",
  };
}

export type Clash = "CONTAINS" | "MAY_CONTAIN" | "NOT_CONFIRMED" | "NOT_MARKED";

const isTreeNut = (code: Allergen) => code === "TREE_NUT" || (TREE_NUTS as readonly Allergen[]).includes(code);

/** The allergens that matter to a guest allergic to `code`: a nut of unknown kind may be any tree nut. */
function relatedTo(code: Allergen): readonly Allergen[] {
  if (code === "TREE_NUT") return ALLERGENS.filter(isTreeNut);
  return isTreeNut(code) ? [code, "TREE_NUT"] : [code];
}

/**
 * How a dish stands against one guest need. Null = nothing known against it. A free-text need cannot be checked, so it is not accepted:
 * show it to the kitchen as it was typed.
 */
export function clash(need: Exclude<GuestNeed, { kind: "OTHER" }>, dish: DishFacts & { allergens: AllergenSet; labels: readonly Diet[]; confirmed: boolean }): Clash | null {
  const against = need.kind === "ALLERGY" ? relatedTo(need.code) : dietConflicts(need.code, dish.allergens, dish).allergens;
  if (dish.allergens.contains.some((a) => against.includes(a))) return "CONTAINS";
  if (dish.allergens.mayContain.some((a) => against.includes(a))) return "MAY_CONTAIN";
  if (!dish.confirmed) return "NOT_CONFIRMED";
  if (need.kind === "ALLERGY") return null;
  const { nonVeg, onionGarlic } = dietConflicts(need.code, dish.allergens, dish);
  return dish.labels.includes(need.code) && !nonVeg && !onionGarlic ? null : "NOT_MARKED";
}
