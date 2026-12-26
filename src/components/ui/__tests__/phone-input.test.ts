import { existsSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getCountries } from "react-phone-number-input";
import { expect, it } from "vitest";
import { PhoneInput } from "../phone-input";

it("the phone field's flags come from this app, one file per country, never from another site (#149)", () => {
  const html = renderToStaticMarkup(createElement(PhoneInput, { id: "p", value: "+919800000003", onChange: () => {} }));
  expect(html).toContain('src="/flags/IN.svg"');
  expect(html).not.toMatch(/https?:\/\/[^"]*\.svg/);
  expect(getCountries().filter((c) => !existsSync(`public/flags/${c}.svg`))).toEqual([]);
});
