import { test, expect } from "@playwright/test";
import { cleanupOnboardingTestUser, kitchenCountryOf } from "./db";
import { signUpCaterer } from "./auth-helpers";

/**
 * Worldwide W7 Task 3: the country picked on the Platform's sign-up page reaches Caterly with `organisation.link`. A UK sign-up lands in a UK kitchen
 * (pounds, London time); an India sign-up lands in the same kitchen as before W7 (rupees, India time, the column defaults). Needs Platform + catering.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  for (const email of cleanupEmails.splice(0)) await cleanupOnboardingTestUser(email);
});

test("a UK sign-up lands in a UK kitchen; an India sign-up lands in today's kitchen", async ({ page }) => {
  test.setTimeout(240_000);
  const uk = `e2e-country-uk-${Date.now()}@example.test`;
  cleanupEmails.push(uk);
  await signUpCaterer(page, uk, { firstName: "London", lastName: "Feasts", phone: "9800000081", country: "United Kingdom" });
  expect(await kitchenCountryOf(uk)).toEqual({ countryCode: "GB", currency: "GBP", timeZone: "Europe/London" });
  await page.goto("/settings/account/currency-preferences");
  await expect(page.locator("main")).toContainText(/Country\s*United Kingdom/);
  await expect(page.getByText("London (GMT/BST)")).toBeVisible();

  await page.context().clearCookies();
  const india = `e2e-country-in-${Date.now()}@example.test`;
  cleanupEmails.push(india);
  await signUpCaterer(page, india, { firstName: "Pune", lastName: "Feasts", phone: "9800000082" });
  expect(await kitchenCountryOf(india)).toEqual({ countryCode: "IN", currency: "INR", timeZone: null });
  await page.goto("/settings/account/currency-preferences");
  await expect(page.locator("main")).toContainText(/Country\s*India/);
  await expect(page.getByText("India (IST, UTC+5:30)")).toBeVisible();
});
