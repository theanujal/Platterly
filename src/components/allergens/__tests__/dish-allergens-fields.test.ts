import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { expect, it } from "vitest";
import { COUNTRIES_BY_CODE } from "@platterly/contract";
import en from "../../../../packages/messages/en.json";
import { EMPTY_DISH_ALLERGENS, type RecipeAllergens } from "@/modules/allergens/dish-state";
import { DishAllergensFields } from "../dish-allergens-fields";

const show = (ingredients: RecipeAllergens[], confirmed = false) => {
  const el = h(DishAllergensFields, { offered: COUNTRIES_BY_CODE.GB.allergens, value: { ...EMPTY_DISH_ALLERGENS, confirmed }, onChange: () => {}, ingredients });
  return renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages: en as never, children: el })).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
};

// W6b: an unchecked ingredient must never read as "contains nothing".
it("says the list is not complete while an ingredient is unchecked, and 'nothing' only when all are checked", () => {
  const masala = show([{ name: "Garam masala", allergens: null }]);
  expect(masala).toContain("Not complete yet: Garam masala not checked.");
  expect(masala).not.toContain("Nothing on the list");
  expect(show([{ name: "Rice", allergens: { contains: [], mayContain: [] } }])).toContain("Nothing on the list");
});

it("shows which ingredient an allergen comes from and why a label is blocked", () => {
  const korma = show([{ name: "Paneer", allergens: { contains: ["MILK"], mayContain: ["SOY"] } }]);
  for (const s of ["Milk (Paneer)", "Soy (Paneer)", "No: contains or may contain Milk"]) expect(korma).toContain(s);
});
