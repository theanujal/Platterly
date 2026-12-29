import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../../../../packages/messages/en.json";
import { AllergenLines, AllergenNote } from "../allergen-lines";

const text = (el: ReactElement, messages: Record<string, unknown> = { allergens: en.allergens }) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale: "en", messages: messages as never, timeZone: "UTC", children: el }))
    .replace(/<[^>]+>/g, "|")
    .replace(/\|+/g, "|");

describe("AllergenLines", () => {
  it("draws nothing, and needs no texts, when the kitchen does not track allergens", () => {
    expect(text(h(AllergenLines, { shown: {}, kitchen: "Spice Room" }), {})).toBe("");
  });

  it("names what a dish contains and may contain, and whose claim a label is", () => {
    expect(text(h(AllergenLines, { shown: { allergens: { contains: ["MILK", "WHEAT"], mayContain: ["CASHEW"] }, labels: ["VEGETARIAN", "NUT_FREE"] }, kitchen: "Spice Room" }))).toBe(
      "|Contains: Milk, Wheat|May contain: Cashew|Marked Vegetarian, Nut-free by Spice Room|",
    );
  });

  it("never reads as free from anything: an empty list is a declaration, an unconfirmed one asks the guest to ask", () => {
    expect(text(h(AllergenLines, { shown: { allergens: { contains: [], mayContain: [] }, labels: [] }, kitchen: "Spice Room" }))).toBe("|No listed allergens declared by Spice Room|");
    expect(text(h(AllergenLines, { shown: { allergens: null }, kitchen: "Spice Room" }))).toBe("|Allergens not confirmed yet. Please ask Spice Room.|");
  });

  it("says who the information comes from", () => {
    expect(text(h(AllergenNote, { kitchen: "Spice Room" }))).toBe("|Allergen information is provided by Spice Room.|");
  });
});
