import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../packages/messages/en.json";
import { MoneyProvider } from "@/lib/money/use-money";
import { MenuSection } from "../_components/menu-section";

// W4 Review Focus 5: a signed-out storefront page must price in its own kitchen's currency, not INR.
describe("storefront money", () => {
  it("shows a UK kitchen's per-plate price in pounds", () => {
    const menu = { id: "m1", name: "Feast", description: null, image: null, pricePerPlate: 1250, sections: [] };
    const section = createElement(MenuSection, { menus: [menu as never], choice: null, listOpen: true, onChoose() {}, onChange() {}, onCancelChange() {} });
    // In a .ts file the providers' required `children` must be a prop to typecheck.
    // eslint-disable-next-line react/no-children-prop
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: en, children: createElement(MoneyProvider, { value: { currency: "GBP", locale: "en-GB" }, children: section }) }));
    expect(html).toContain("£1,250.00");
    expect(html).not.toContain("₹");
  });
});
