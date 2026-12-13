import { test, expect, type Locator, type Page } from "@playwright/test";
import { addInAppNotification, cleanupOnboardingTestUser } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, setUserLocale } from "./language-helpers";

/**
 * Languages L2, area 5: the header bell in the person's chosen language. Three rows for the signed-in person: one keyed `orderNew`, one
 * keyed `trialEnding` (3 days), one written before keys existed. English shows the stored text word for word; Hindi shows the Hindi
 * drafts for the keyed rows, the old row in its stored English, typed names as typed and no raw key; "Mark all read" in Hindi clears the
 * unread badge. Production stays English only (`READY`); this runs on the dev server, which offers every language.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

// What the triggers store today (English), and the Hindi drafts (`packages/messages/hi.json`) the keyed rows show instead.
const ORDER_EN = { title: "New order", message: "Order ORD-7 from Asha Rao for 5 Dec 2026." };
const TRIAL_EN = { title: "Your trial ends in 3 days", message: "Your free trial ends in 3 days. Upgrade to keep every feature." };
const OLD_EN = { title: "Payment received", message: "Asha Rao paid ₹5,000 for ORD-7." };
const ORDER_HI_TITLE = "नया ऑर्डर";
const TRIAL_HI = { title: "आपका ट्रायल 3 दिनों में खत्म होगा", message: "आपका फ़्री ट्रायल 3 दिनों में खत्म होगा। हर फ़ीचर रखने के लिए अपग्रेड करें।" };

/** The bell's list. Opened from /orders, which has no claim-link dialog; any other dialog (the push prompt) is closed first. */
async function openBell(page: Page, name: string): Promise<Locator> {
  await page.goto("/orders");
  const dialog = page.getByRole("dialog");
  await dialog.waitFor({ state: "visible", timeout: 3_000 }).catch(() => {});
  if (await dialog.count()) await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name, exact: true }).click();
  const list = page.locator('[data-slot="popover-content"]');
  await expect(list).toBeVisible();
  return list;
}

test("the bell in English and Hindi: keyed rows translated, an old row in English, Mark all read clears the badge", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `e2e-lang-bell-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);

  await addInAppNotification(email, ORDER_EN.title, ORDER_EN.message, { textKey: "orderNew", textParams: { orderNumber: "ORD-7", customerName: "Asha Rao", eventDate: "2026-12-05" } });
  await addInAppNotification(email, TRIAL_EN.title, TRIAL_EN.message, { event: "system.alert", textKey: "trialEnding", textParams: { days: 3 } });
  await addInAppNotification(email, OLD_EN.title, OLD_EN.message, { event: "payment.received" });

  // English: the stored text, word for word.
  let list = await openBell(page, "Notifications, 3 unread");
  for (const text of [ORDER_EN, TRIAL_EN, OLD_EN].flatMap((row) => [row.title, row.message])) await expect(list.getByText(text, { exact: true })).toBeVisible();
  await expectNoRawKeys(page);
  await page.keyboard.press("Escape");

  // Hindi: the keyed rows in Hindi, the old row as stored, typed names as typed.
  await setUserLocale(email, "hi");
  list = await openBell(page, "नोटिफ़िकेशन, 3 बिना पढ़े");
  await expect(list.getByText(ORDER_HI_TITLE, { exact: true })).toBeVisible();
  await expect(list.getByText(/Asha Rao से .*ऑर्डर ORD-7।/)).toBeVisible();
  await expect(list.getByText(TRIAL_HI.title, { exact: true })).toBeVisible();
  await expect(list.getByText(TRIAL_HI.message, { exact: true })).toBeVisible();
  await expect(list.getByText(OLD_EN.title, { exact: true })).toBeVisible();
  await expect(list.getByText(OLD_EN.message, { exact: true })).toBeVisible();
  const shown = await list.innerText();
  for (const text of [ORDER_EN.title, ORDER_EN.message, TRIAL_EN.title, TRIAL_EN.message]) expect(shown, text).not.toContain(text);
  await expectNoRawKeys(page);

  // "Mark all read" in Hindi clears the badge, and it stays cleared after a reload.
  await list.getByRole("button", { name: "सभी को पढ़ा हुआ करें" }).click();
  await expect(page.getByRole("button", { name: "नोटिफ़िकेशन", exact: true })).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole("button", { name: "नोटिफ़िकेशन", exact: true })).toBeVisible();
});
