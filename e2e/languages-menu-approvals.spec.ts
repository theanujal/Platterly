import { test, expect, type Page } from "@playwright/test";
import { cleanupOnboardingTestUser, removeOrderMeals, seedReviewFixture, setMemberRole, setRoleGrants } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, expectNoSidewaysScroll, setUserLocale, sidewaysOverflow } from "./language-helpers";

/**
 * Languages L2, area 4: the menu-approval screens in the person's chosen language. For each route (the order's Menu Approval tab as owner,
 * the `/menu-approvals` queue and the approve-only view of a role that approves menus but cannot open Orders): English shows today's words
 * exactly, Hindi shows the Hindi drafts and none of the English they replaced, no catalog key shows raw, and at 375 px Hindi scrolls
 * sideways no more than English. In Hindi a note can be saved and "Send Menu for Approval" with no meal gives the Hindi refusal.
 * Production stays English only (`READY`); these run on the dev server, which offers every language.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

// The browser's clock is pinned, so dates the page works out in the browser read the same on every run. Seeded dates are fixed too.
const PINNED = new Date("2026-12-01T10:00:00+05:30");

const DESKTOP = { width: 1280, height: 900 };

/** The English each view shows today (Task 0 baselines), and the Hindi drafts that replace it. The planner's headings are numbered. */
const TAB_EN = ["The team is reviewing the menu. Nothing has gone to the customer yet.", "Send Menu for Approval", "Team Notes", "1. Menu Preference", "2. Event Dates & Meals"];
const TAB_HI = ["टीम मेन्यू की समीक्षा कर रही है। ग्राहक को अभी कुछ नहीं भेजा गया।", "मेन्यू मंज़ूरी के लिए भेजें", "टीम नोट्स", "1. मेन्यू पसंद", "2. इवेंट की तारीख़ें और खाने"];
// Only the approve-only view has the card's own save button; the order tab saves through the order's "Save changes".
const SAVE_EN = "Save Changes";
const SAVE_HI = "बदलाव सेव करें";
const QUEUE_EN = ["Every customer's menu selection, from kitchen review through to a final, locked menu.", "All Status", "Recent First"];
const QUEUE_HI = ["हर ग्राहक का चुना हुआ मेन्यू, किचन की समीक्षा से लेकर पक्के, लॉक मेन्यू तक।", "सभी स्टेटस", "नए पहले"];

async function open(page: Page, url: string) {
  await page.setViewportSize(DESKTOP);
  await page.goto(url);
  await expect(page.locator("main")).toBeVisible();
}

async function expectAll(page: Page, phrases: string[]) {
  for (const phrase of phrases) await expect(page.locator("main").getByText(phrase, { exact: true }).first(), phrase).toBeVisible();
}

async function expectNone(page: Page, phrases: string[]) {
  const text = await page.locator("main").innerText();
  for (const phrase of phrases) expect(text, phrase).not.toContain(phrase);
}

test("the order's Menu Approval tab in English and Hindi: words, version view, a note and the no-meal refusal", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-tab-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  await page.clock.setFixedTime(PINNED);
  const draft = await seedReviewFixture(email, { ordinal: 91, customer: "Lang Draft", status: "DRAFT", notes: [{ authorType: "CUSTOMER", body: "Less spicy please" }] });
  const sent = await seedReviewFixture(email, { ordinal: 92, customer: "Lang Sent", status: "SENT_TO_CUSTOMER", versions: 2, link: true });
  const empty = await seedReviewFixture(email, { ordinal: 93, customer: "Lang Empty", status: "DRAFT" });
  await removeOrderMeals(empty.orderId);
  const tab = `/orders/${draft.orderId}?tab=approval`;

  // English: today's words, word for word.
  await open(page, tab);
  await expectAll(page, [...TAB_EN, "Pricing Summary"]);
  await expectNoRawKeys(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const englishOverflow = await sidewaysOverflow(page);
  await open(page, `/orders/${sent.orderId}?tab=approval&version=1`);
  await expect(page.getByText(/Viewing Version 1, sent .+ — read only/)).toBeVisible();

  // Hindi: the drafts, none of the English they replace; typed names stay as typed.
  await setUserLocale(email, "hi");
  await open(page, tab);
  await expectAll(page, [...TAB_HI, "कीमत का सारांश"]);
  await expectNone(page, [...TAB_EN, "Pricing Summary"]);
  await expect(page.getByText("Royal Dinner 91").first()).toBeVisible();
  await expect(page.getByText("Less spicy please").first()).toBeVisible();
  await expectNoRawKeys(page);
  await expectNoSidewaysScroll(page, englishOverflow);

  // A note saved in Hindi lands in Team Notes.
  await page.setViewportSize(DESKTOP);
  await page.getByRole("button", { name: "+ नोट जोड़ें" }).click();
  await page.locator("#ma-add-note").fill("हिंदी में टीम नोट");
  await page.getByRole("button", { name: "नोट सेव करें" }).click();
  await expect(page.getByText("हिंदी में टीम नोट").first()).toBeVisible();

  // The version view in Hindi.
  await open(page, `/orders/${sent.orderId}?tab=approval&version=1`);
  await expect(page.getByText(/वर्ज़न 1 देख रहे हैं, .+ को भेजा गया — सिर्फ़ पढ़ने के लिए/)).toBeVisible();
  await expectNone(page, ["Viewing Version", "read only"]);
  await expectNoRawKeys(page);

  // "Send Menu for Approval" with no meal: the refusal comes in Hindi.
  await open(page, `/orders/${empty.orderId}?tab=approval`);
  // The refusal is checked in the browser (no server call): a click before the card's handler is attached does nothing, so click until it shows.
  await expect(async () => {
    await page.getByRole("button", { name: "मेन्यू मंज़ूरी के लिए भेजें", exact: true }).click();
    await expect(page.getByText("कम से कम एक खाना चुनें।")).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  await expectNone(page, ["Select at least one meal."]);
});

test("the queue and the approve-only view in English and Hindi, for a role that approves menus but cannot open Orders", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-queue-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  await page.clock.setFixedTime(PINNED);
  const draft = await seedReviewFixture(email, { ordinal: 94, customer: "Lang Queue", status: "DRAFT" });
  await setRoleGrants(email, "salesEvents", { menus: ["view", "approve"] });
  await setMemberRole(email, "salesEvents");

  // English.
  await open(page, "/menu-approvals");
  await expectAll(page, QUEUE_EN);
  await expect(page.getByText("Lang Queue").first()).toBeVisible();
  await expectNoRawKeys(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const queueOverflow = await sidewaysOverflow(page);
  await open(page, `/menu-approvals/${draft.selectionId}`);
  await expect(page).toHaveURL(new RegExp(`/orders/${draft.orderId}\\?tab=approval$`));
  await expect(page.getByTestId("approval-only-order")).toBeVisible();
  await expectAll(page, [...TAB_EN, SAVE_EN]);
  await page.setViewportSize({ width: 375, height: 812 });
  const viewOverflow = await sidewaysOverflow(page);

  // Hindi.
  await setUserLocale(email, "hi");
  await open(page, "/menu-approvals");
  await expectAll(page, QUEUE_HI);
  await expectNone(page, QUEUE_EN);
  await expect(page.getByText("Lang Queue").first()).toBeVisible();
  await expectNoRawKeys(page);
  await expectNoSidewaysScroll(page, queueOverflow);
  await open(page, `/menu-approvals/${draft.selectionId}`);
  await expect(page.getByTestId("approval-only-order")).toBeVisible();
  await expectAll(page, [...TAB_HI, SAVE_HI]);
  await expectNone(page, [...TAB_EN, SAVE_EN]);
  await expectNoRawKeys(page);
  await expectNoSidewaysScroll(page, viewOverflow);
});
