import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { DIETS, parseAllergenSet, type AllergenSet, type Diet, type DishFacts } from "@platterly/contract/allergens";
import { audit } from "@/lib/audit/audit";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { currentAllergens, labelAllowed, NO_ALLERGENS, NO_FACTS, sameAllergens, uncheckedIngredients, type DishAllergensInput, type RecipeAllergens, type ShownAllergens } from "./dish-state";
import { allergensOn } from "./settings";

/** The columns of a dish or an add-on that this file reads. */
type Saved = { allergens: unknown; dietaryLabels: string[]; allergensConfirmed: unknown; allergensConfirmedAt: Date | null };
const SAVED = { id: true, allergens: true, dietaryLabels: true, allergensConfirmed: true, allergensConfirmedAt: true } as const;
const RECIPE = { select: { ingredients: { select: { inventory: { select: { name: true, allergens: true } } }, orderBy: { inventory: { name: "asc" } } } } } as const;

export interface AllergenState {
  facts: DishFacts;
  /** Everything known now: by hand and from the recipe. Show it to a customer only when `confirmed`. */
  current: AllergenSet;
  manual: AllergenSet;
  ingredients: RecipeAllergens[];
  /** Recipe ingredients nobody checked yet. */
  unchecked: string[];
  /** The kitchen's labels, without any the list contradicts. */
  labels: Diet[];
  /** True only while the list is exactly the one the kitchen confirmed and every ingredient is checked. */
  confirmed: boolean;
  confirmedAt: Date | null;
}

const recipeAllergens = (recipe: { ingredients: { inventory: { name: string; allergens: unknown } }[] } | null): RecipeAllergens[] =>
  recipe?.ingredients.map(({ inventory }) => ({ name: inventory.name, allergens: parseAllergenSet(inventory.allergens) })) ?? [];

function stateOf(saved: Saved, ingredients: RecipeAllergens[], facts: DishFacts): AllergenState {
  const manual = saved.allergens === null ? NO_ALLERGENS : parseAllergenSet(saved.allergens);
  const current = currentAllergens(manual ?? NO_ALLERGENS, ingredients);
  const unchecked = uncheckedIngredients(ingredients);
  const agreed = parseAllergenSet(saved.allergensConfirmed);
  return {
    facts: { foodType: facts.foodType, onionGarlic: facts.onionGarlic },
    current,
    manual: manual ?? NO_ALLERGENS,
    ingredients,
    unchecked,
    labels: DIETS.filter((d) => saved.dietaryLabels.includes(d) && labelAllowed(d, current, facts)),
    confirmed: manual !== null && agreed !== null && unchecked.length === 0 && sameAllergens(agreed, current),
    confirmedAt: saved.allergensConfirmedAt,
  };
}

/** The allergens of these dishes, by dish id, in one query. A dish of another kitchen is left out. The caller checks `allergensOn` first. */
export async function dishAllergens(organizationId: string, menuItemIds?: string[]): Promise<Map<string, AllergenState>> {
  const dishes = await prisma.menuItem.findMany({
    where: { organizationId, id: menuItemIds && { in: menuItemIds } },
    select: { ...SAVED, foodType: true, onionGarlic: true, recipe: RECIPE },
  });
  return new Map(dishes.map((d) => [d.id, stateOf(d, recipeAllergens(d.recipe), d)]));
}

/** The same for add-ons, which have no recipe. A Setup Style is not food, so it is left out. */
export async function addOnAllergens(organizationId: string, addOnIds?: string[]): Promise<Map<string, AllergenState>> {
  const addOns = await prisma.addOn.findMany({ where: { organizationId, id: addOnIds && { in: addOnIds }, type: { not: "SETUP_STYLE" } }, select: SAVED });
  return new Map(addOns.map((a) => [a.id, stateOf(a, [], NO_FACTS)]));
}

/** A dish or an add-on on a customer's page. Neither id = a line with nothing behind it. */
type CustomerLine = { menuItemId?: string | null; addOnId?: string | null };

/**
 * What a customer may read about each of these lines (Task 6), for the storefront, the approval page and the quotation page. Only a confirmed
 * list is ever given; anything else, a deleted dish included, reads as not confirmed.
 */
export async function customerAllergens(organizationId: string, lines: readonly CustomerLine[]): Promise<(line: CustomerLine) => ShownAllergens> {
  if (!(await allergensOn(organizationId))) return () => ({});
  const ids = (key: keyof CustomerLine) => [...new Set(lines.flatMap((line) => line[key] ?? []))];
  const addOnIds = ids("addOnId");
  const [dishes, addOns, decor] = await Promise.all([
    dishAllergens(organizationId, ids("menuItemId")),
    addOnAllergens(organizationId, addOnIds),
    prisma.addOn.findMany({ where: { organizationId, id: { in: addOnIds }, type: "SETUP_STYLE" }, select: { id: true } }),
  ]);
  const notFood = new Set(decor.map((a) => a.id));
  return ({ menuItemId, addOnId }) => {
    if (addOnId && notFood.has(addOnId)) return {};
    const state = dishes.get(menuItemId ?? "") ?? addOns.get(addOnId ?? "");
    return state?.confirmed ? { allergens: state.current, labels: state.labels } : { allergens: null };
  };
}

const labelName = (label: Diet) => label[0] + label.slice(1).toLowerCase().replace("_", "-");

/**
 * The allergen columns to write when a dish or an add-on is saved. Throws before anything is written: on a label the list contradicts, and
 * on a confirmation that misses an unchecked ingredient or was given for another list than today's.
 */
export async function allergenColumns(organizationId: string, input: DishAllergensInput | undefined, actorUserId: string, saved: (Saved & { id: string }) | null, facts: DishFacts = NO_FACTS) {
  if (!input || !(await allergensOn(organizationId))) return {};
  // An add-on's id finds no recipe here, which is right: it has none.
  const recipe = saved && (await prisma.recipe.findFirst({ where: { organizationId, menuItemId: saved.id }, ...RECIPE }));
  const ingredients = recipeAllergens(recipe);
  const current = currentAllergens(input.manual, ingredients);

  const untrue = input.labels.find((label) => !labelAllowed(label, current, facts));
  if (untrue) throw new ValidationError(`The label ${labelName(untrue)} does not fit what this contains. Untick it, or correct the list.`);

  const lists = { allergens: input.manual, dietaryLabels: input.labels };
  if (!input.confirm) return { ...lists, allergensConfirmed: Prisma.DbNull, allergensConfirmedAt: null, allergensConfirmedByUserId: null };

  const unchecked = uncheckedIngredients(ingredients);
  if (unchecked.length > 0) throw new ValidationError(`Check the allergens of these ingredients in Inventory first: ${unchecked.join(", ")}.`);
  if (!sameAllergens(input.confirm, current)) throw new ValidationError("The allergens changed while this was open. Open it again and check the list.");
  const before = parseAllergenSet(saved?.allergensConfirmed);
  return before && sameAllergens(before, current) ? lists : { ...lists, allergensConfirmed: current, allergensConfirmedAt: new Date(), allergensConfirmedByUserId: actorUserId };
}

/** Puts a new confirmation in the audit log in its own row: who vouched for which list. The save itself has its usual row. */
export async function auditConfirmation(organizationId: string, actorUserId: string, recordType: "MenuItem" | "AddOn", columns: { allergensConfirmed?: Prisma.InputJsonValue | typeof Prisma.DbNull; allergensConfirmedAt?: Date | null; dietaryLabels?: Diet[] }, record: { id: string; name: string }) {
  if (!columns.allergensConfirmedAt) return;
  await audit({ organizationId, actorUserId, action: "allergens.confirm", recordType, recordId: record.id, after: { name: record.name, allergens: columns.allergensConfirmed as Prisma.InputJsonValue, labels: columns.dietaryLabels ?? [] } });
}

/** What a duplicate takes over: the list and the labels, never the confirmation. Copied even while India has the switch off, so nothing gets lost. */
export const copiedAllergens = (source: { allergens: Prisma.JsonValue; dietaryLabels: string[] }) => ({ allergens: source.allergens ?? Prisma.DbNull, dietaryLabels: source.dietaryLabels });
