import { DIETS, dietConflicts, mergeAllergens, parseAllergenSet, type Allergen, type AllergenSet, type Diet, type DishFacts } from "@platterly/contract/allergens";

/** The allergen rules of a dish or an add-on (W6b). Client-safe, so the form and the server can never disagree. */

/** One recipe line's ingredient. Null = nobody checked it yet. */
export type RecipeAllergens = { name: string; allergens: AllergenSet | null };

/** What a form sends. `confirm` is the whole list the person saw when they ticked "checked"; null = not confirmed. */
export type DishAllergensInput = { manual: AllergenSet; labels: Diet[]; confirm: AllergenSet | null };

/**
 * What a customer may read about one dish (Task 6). No keys at all = the kitchen does not track allergens, or it is not food: say nothing.
 * `allergens: null` = not confirmed, so neither a list nor a label is given.
 */
export type ShownAllergens = { allergens?: AllergenSet | null; labels?: Diet[] };

/** Just those keys of a wider row, so an untracked dish adds nothing to a page. */
export const shownOf = ({ allergens, labels }: ShownAllergens): ShownAllergens => (allergens === undefined ? {} : { allergens, ...(labels ? { labels } : {}) });

export const NO_ALLERGENS: AllergenSet = { contains: [], mayContain: [] };
export const NO_FACTS: DishFacts = { foodType: null, onionGarlic: null };

export const sameAllergens = (a: AllergenSet, b: AllergenSet) => JSON.stringify(mergeAllergens(a)) === JSON.stringify(mergeAllergens(b));

/** Everything known about the dish: added by hand plus each ingredient of its recipe, Draft or not. */
export const currentAllergens = (manual: AllergenSet, ingredients: readonly RecipeAllergens[]): AllergenSet => mergeAllergens(manual, ...ingredients.flatMap((i) => i.allergens ?? []));

export const uncheckedIngredients = (ingredients: readonly RecipeAllergens[]): string[] => ingredients.filter((i) => i.allergens === null).map((i) => i.name);

/** The ingredients an allergen comes from. */
export const allergenSources = (code: Allergen, key: keyof AllergenSet, ingredients: readonly RecipeAllergens[]): string[] => ingredients.filter((i) => i.allergens?.[key].includes(code)).map((i) => i.name);

export function labelAllowed(label: Diet, list: AllergenSet, facts: DishFacts): boolean {
  const { allergens, nonVeg, onionGarlic } = dietConflicts(label, list, facts);
  return allergens.length === 0 && !nonVeg && !onionGarlic;
}

/** Reads the form's JSON. Anything unreadable is refused, never saved as "contains nothing". */
export function parseDishAllergens(raw: string): DishAllergensInput {
  let value: Record<string, unknown> | null = null;
  try {
    value = JSON.parse(raw) as Record<string, unknown> | null;
  } catch {
    // Refused below.
  }
  const manual = parseAllergenSet(value?.manual);
  const confirm = value?.confirm == null ? null : parseAllergenSet(value.confirm);
  const labels = value?.labels;
  if (!manual || (value?.confirm != null && !confirm) || !Array.isArray(labels) || !labels.every((l) => (DIETS as readonly unknown[]).includes(l))) throw new Error("Choose the allergens and labels from the lists.");
  return { manual, labels: DIETS.filter((d) => labels.includes(d)), confirm };
}

/** The allergen part of the dish and add-on forms. */
export type DishAllergensValue = { manual: AllergenSet; labels: Diet[]; confirmed: boolean };
export const EMPTY_DISH_ALLERGENS: DishAllergensValue = { manual: NO_ALLERGENS, labels: [], confirmed: false };

/** What the form posts: only labels that still fit, and with the tick the list as it stands on the screen. */
export function dishAllergensField(value: DishAllergensValue, ingredients: readonly RecipeAllergens[], facts: DishFacts): string {
  const list = currentAllergens(value.manual, ingredients);
  const input: DishAllergensInput = { manual: value.manual, labels: value.labels.filter((l) => labelAllowed(l, list, facts)), confirm: value.confirmed ? list : null };
  return JSON.stringify(input);
}
