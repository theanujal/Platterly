import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { kitchenMoney } from "@platterly/contract/money";
import { describe, expect, it } from "vitest";
import { MoneyProvider } from "@/lib/money/use-money";
import { MoneyIcon } from "../money-icon";

describe("MoneyIcon (#201)", () => {
  it.each([["INR", "indian-rupee"], ["GBP", "pound-sterling"], ["USD", "dollar-sign"], ["CAD", "dollar-sign"], ["AUD", "dollar-sign"]])("%s shows %s", (currency, icon) => {
    const html = renderToStaticMarkup(h(MoneyProvider, { value: kitchenMoney({ currency }), children: h(MoneyIcon) }));
    expect(html).toContain(`lucide-${icon}`);
  });
});
