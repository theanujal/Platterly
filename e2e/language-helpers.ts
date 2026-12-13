import { expect, type Page } from "@playwright/test";
import en from "../packages/messages/en.json";

export { setUserLocale } from "./db";

// A raw key is "<catalog namespace>.<key>" left on screen when a translation is missing from the page's provider. Anchored to the real
// namespaces, so an email or host name on the page ("example.test") is not mistaken for one.
const RAW_KEY = new RegExp(`\\b(${Object.keys(en).join("|")})(\\.[a-zA-Z0-9_]+)+\\b`);

/** No catalog key shows raw in the page's visible text. */
export async function expectNoRawKeys(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(text.match(RAW_KEY)?.[0] ?? null, "raw catalog key on the page").toBeNull();
}

/** How many pixels the page scrolls sideways (0 when it fits). Compare a language against English on the same page and width. */
export async function sidewaysOverflow(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** At 375 px the page scrolls sideways no more than `english` (the orders pages already do in English, #157). */
export async function expectNoSidewaysScroll(page: Page, english = 0): Promise<void> {
  await page.setViewportSize({ width: 375, height: 812 });
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(english);
}
