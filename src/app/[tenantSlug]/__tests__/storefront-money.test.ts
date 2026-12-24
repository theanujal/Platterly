import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../../packages/messages/en.json";
import { countryOf } from "@platterly/contract";
import { MoneyProvider } from "@/lib/money/use-money";
import { PlateTaxProvider } from "@/lib/money/use-plate-price";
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

  it("shows a UK kitchen's price with VAT first, and the price without it", () => {
    const menu = { id: "m1", name: "Feast", description: null, image: null, pricePerPlate: 10, sections: [] };
    const section = createElement(MenuSection, { menus: [menu as never], choice: null, listOpen: true, onChoose() {}, onChange() {}, onCancelChange() {} });
    // eslint-disable-next-line react/no-children-prop
    const taxed = createElement(PlateTaxProvider, { value: { lines: [{ name: "VAT", rate: 20 }], country: { tax: countryOf("GB").tax } }, children: section });
    // eslint-disable-next-line react/no-children-prop
    const html = renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "en", messages: en, children: createElement(MoneyProvider, { value: { currency: "GBP", locale: "en-GB" }, children: taxed }) }));
    expect(html).toContain("£12.00 with VAT");
    expect(html).toContain("£10.00 + VAT");
    expect(html.indexOf("£12.00")).toBeLessThan(html.indexOf("£10.00"));
  });
});
