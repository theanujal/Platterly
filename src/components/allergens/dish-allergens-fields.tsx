"use client";

import { useTranslations } from "next-intl";
import { DIETS, dietConflicts, type Allergen, type AllergenSet, type Diet, type DishFacts } from "@platterly/contract/allergens";
import { Checkbox } from "@/components/ui/checkbox";
import { allergenSources, currentAllergens, labelAllowed, NO_FACTS, uncheckedIngredients, type DishAllergensValue, type RecipeAllergens } from "@/modules/allergens/dish-state";
import { AllergenPicker } from "./allergen-picker";

interface DishAllergensFieldsProps {
  /** From `useAllergens()`: the country's own list. */
  offered: readonly Allergen[];
  value: DishAllergensValue;
  onChange: (value: DishAllergensValue) => void;
  /** The saved recipe's ingredients. An add-on has none. */
  ingredients?: readonly RecipeAllergens[];
  facts?: DishFacts;
}

/** The "Allergens and Diets" block of the dish and add-on forms (W6b): what the recipe brings, what the person adds, the labels and the confirmation. */
export function DishAllergensFields({ offered, value, onChange, ingredients = [], facts = NO_FACTS }: DishAllergensFieldsProps) {
  const t = useTranslations("allergens");
  const list = currentAllergens(value.manual, ingredients);
  const unchecked = uncheckedIngredients(ingredients);
  const names = (codes: readonly Allergen[]) => codes.map((code) => t(`names.${code}`)).join(", ");

  const lines = (set: AllergenSet, sources: boolean) =>
    (["contains", "mayContain"] as const)
      .filter((key) => set[key].length > 0)
      .map((key) => (
        <p key={key}>
          <span className="font-medium">{t(key)}:</span> {sources ? set[key].map((code) => `${t(`names.${code}`)} (${allergenSources(code, key, ingredients).join(", ")})`).join(", ") : names(set[key])}
        </p>
      ));
  const empty = (set: AllergenSet) => set.contains.length + set.mayContain.length === 0;
  const fromRecipe = currentAllergens({ contains: [], mayContain: [] }, ingredients);

  const blockedBy = (diet: Diet) => {
    const { allergens, nonVeg } = dietConflicts(diet, list, facts);
    return allergens.length > 0 ? t("blocked", { names: names(allergens) }) : t(nonVeg ? "blockedNonVeg" : "blockedOnionGarlic");
  };

  return (
    <fieldset className="flex min-w-0 flex-col gap-4 rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-medium">{t("dishTitle")}</legend>
      {!empty(fromRecipe) && (
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{t("fromRecipe")}</span>
          {lines(fromRecipe, true)}
        </div>
      )}
      {unchecked.length > 0 && <p className="rounded-md bg-warning/10 p-3 text-sm text-warning">{t("unchecked", { names: unchecked.join(", ") })}</p>}

      <div className="flex flex-col gap-2">
        {ingredients.length > 0 && (
          <div>
            <span className="text-sm font-semibold">{t("byHand")}</span>
            <p className="text-xs text-muted-foreground">{t("byHandHint")}</p>
          </div>
        )}
        {/* A changed list has to be confirmed again, so the tick goes off. */}
        <AllergenPicker offered={offered} value={value.manual} onChange={(manual) => onChange({ ...value, manual, confirmed: false })} />
      </div>

      <div className="flex flex-col gap-2">
        <div>
          <span className="text-sm font-semibold">{t("labels")}</span>
          <p className="text-xs text-muted-foreground">{t("labelsHint")}</p>
        </div>
        <div className="grid grid-cols-1 gap-x-5 gap-y-2 sm:grid-cols-2">
          {DIETS.map((diet) => {
            const allowed = labelAllowed(diet, list, facts);
            return (
              <label key={diet} htmlFor={`diet-${diet}`} className="flex items-start gap-2 text-sm">
                <Checkbox
                  id={`diet-${diet}`}
                  className="mt-0.5"
                  disabled={!allowed}
                  checked={allowed && value.labels.includes(diet)}
                  onCheckedChange={(checked) => onChange({ ...value, labels: checked === true ? [...value.labels, diet] : value.labels.filter((l) => l !== diet) })}
                />
                <span className="min-w-0">
                  {t(`diets.${diet}`)}
                  {!allowed && <span className="block text-xs text-muted-foreground">{blockedBy(diet)}</span>}
                </span>
              </label>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-4 text-sm">
        <span className="font-semibold">{t("wholeList")}</span>
        {/* An unchecked ingredient must never read as "nothing". */}
        {empty(list) && unchecked.length === 0 ? <p>{t("none")}</p> : lines(list, false)}
        {unchecked.length > 0 && <p className="text-warning">{t("incomplete", { names: unchecked.join(", ") })}</p>}
        <label htmlFor="allergens-confirm" className="flex items-start gap-2">
          <Checkbox id="allergens-confirm" className="mt-0.5" disabled={unchecked.length > 0} checked={value.confirmed && unchecked.length === 0} onCheckedChange={(checked) => onChange({ ...value, confirmed: checked === true })} />
          <span className="min-w-0">
            {t("confirm")}
            <span className="block text-xs text-muted-foreground">{t("confirmHint")}</span>
          </span>
        </label>
      </div>
    </fieldset>
  );
}
