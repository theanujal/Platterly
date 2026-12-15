import { test, expect, type Page } from "@playwright/test";
import { cleanupOnboardingTestUser, seedCustomers } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, expectNoSidewaysScroll, setUserLocale, sidewaysOverflow } from "./language-helpers";

/**
 * Languages L2, area 6: the Customers screens in the person's chosen language. For the list and a customer's profile: English shows
 * today's words exactly, Hindi shows the Hindi drafts and none of the English they replaced, no catalog key shows raw, and at 375 px
 * Hindi scrolls sideways no more than English. In Hindi a note can be added, Add Customer with a phone another customer has gives the
 * Hindi refusal, and the Edit drawer's Save stays off until a field changes. Production stays English only (`READY`); these run on
 * the dev server, which offers every language.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

const DESKTOP = { width: 1280, height: 900 };
// seedCustomers names the first one "Paging Customer 01", phone +919700000001: a lead with no orders.
const NAME = "Paging Customer 01";

/** The English each view shows today (Task 0 baselines), and the Hindi drafts that replace it. */
const LIST_EN = ["Leads and customers — every person you've enquired with or catered for, in one place.", "Add Customer"];
const LIST_HI = ["लीड और ग्राहक — हर वह व्यक्ति जिसने आपसे पूछताछ की या जिसके लिए आपने कैटरिंग की, एक ही जगह।", "ग्राहक जोड़ें"];
const PROFILE_EN = ["Back to Customers", "Recent Activity", "No orders yet for this customer.", "Send Menu on WhatsApp"];
const PROFILE_HI = ["ग्राहकों पर वापस जाएँ", "हाल की गतिविधि", "इस ग्राहक का अभी कोई ऑर्डर नहीं।", "WhatsApp पर मेन्यू भेजें"];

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

async function profileUrl(page: Page): Promise<string> {
  await open(page, "/customers");
  await page.getByRole("link", { name: NAME }).first().click();
  await expect(page).toHaveURL(/\/customers\/[^/]+$/);
  return new URL(page.url()).pathname;
}

test("the customers list and a profile in English and Hindi: words, raw keys, 375 px", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-cust-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  await seedCustomers(email, 1);
  const profile = await profileUrl(page);

  // English: today's words, word for word.
  await open(page, "/customers");
  await expectAll(page, LIST_EN);
  await expectNoRawKeys(page);
  await page.setViewportSize({ width: 375, height: 812 });
  const listOverflow = await sidewaysOverflow(page);
  await open(page, profile);
  await expectAll(page, [...PROFILE_EN, NAME]);
  await expect(page.locator("main").getByText(/^Lead Since \d{2} \w{3} \d{4}$/).first()).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  const profileOverflow = await sidewaysOverflow(page);

  // Hindi: the drafts, none of the English they replace; the customer's name stays as typed.
  await setUserLocale(email, "hi");
  await open(page, "/customers");
  await expectAll(page, [...LIST_HI, NAME]);
  await expectNone(page, LIST_EN);
  await expectNoRawKeys(page);
  await expectNoSidewaysScroll(page, listOverflow);
  await open(page, profile);
  await expectAll(page, [...PROFILE_HI, NAME]);
  await expectNone(page, PROFILE_EN);
  await expectNoRawKeys(page);
  await expectNoSidewaysScroll(page, profileOverflow);
});

test("in Hindi: a note is added, a taken phone is refused in Hindi, Edit's Save waits for a change", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-cust-act-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  await seedCustomers(email, 1);
  const profile = await profileUrl(page);
  await setUserLocale(email, "hi");

  // A note, from the Notes tab.
  await open(page, profile);
  await page.getByRole("tab", { name: "नोट्स" }).click();
  const panel = page.getByRole("tabpanel");
  await panel.getByPlaceholder("नोट लिखें: पसंद, एलर्जी, आपके बारे में कैसे पता चला…").fill("कम तेल, काजू से एलर्जी");
  await panel.getByRole("button", { name: "नोट जोड़ें" }).click();
  await expect(panel.getByText("कम तेल, काजू से एलर्जी")).toBeVisible();
  await expect(panel.getByText("अभी कोई नोट नहीं।")).toHaveCount(0);

  // Edit: Save stays off until something changes (the label is translated, the rule must still hold).
  await page.getByRole("button", { name: `${NAME} बदलें` }).click();
  const drawer = page.getByRole("dialog");
  const save = drawer.getByRole("button", { name: "बदलाव सेव करें" });
  await expect(save).toBeDisabled();
  await drawer.getByLabel("ईमेल").fill("paging01@example.test");
  await expect(save).toBeEnabled();
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "बदलाव छोड़ें" }).click();

  // Add Customer with the phone the seeded customer already has: the Hindi refusal, the name as typed.
  await open(page, "/customers");
  await page.getByRole("button", { name: "ग्राहक जोड़ें" }).first().click();
  const add = page.getByRole("dialog");
  await add.getByLabel("नाम").fill("Second Person");
  await add.getByLabel("फ़ोन", { exact: true }).fill("9700000001");
  await add.getByRole("button", { name: "ग्राहक बनाएँ" }).click();
  await expect(add.getByRole("alert")).toHaveText(`यह फ़ोन नंबर पहले से ${NAME} का है।`);
});
