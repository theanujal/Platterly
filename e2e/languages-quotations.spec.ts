import { test, expect, type Page } from "@playwright/test";
import { cleanupOnboardingTestUser, seedQuotations } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, expectNoSidewaysScroll, setUserLocale, sidewaysOverflow } from "./language-helpers";

/**
 * Languages L2, area 7: the Quotations screens in the person's chosen language. For the list, a draft quotation and the new-quotation
 * form: English shows today's words exactly, Hindi shows the Hindi drafts and none of the English they replaced, no catalog key shows
 * raw, and at 375 px Hindi scrolls sideways no more than English. In Hindi, saving or sending a quotation with no venue gives the
 * Hindi required-field message (from the form and from the server), and Send Quotation on a complete draft moves it to Sent with the
 * Hindi notice. Production stays English only (`READY`); these run on the dev server, which offers every language.
 *
 * Run it with the dev server's WhatsApp off (blank WACRM_BASE_URL / WACRM_API_KEY): Send notifies, and locally every WhatsApp goes
 * to the one test number. The seeded customer has no email, so no email goes out either.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

const DESKTOP = { width: 1280, height: 900 };

/** The English each view shows today (Task 0 baselines), and the Hindi drafts that replace it. */
const LIST_EN = ["Send a priced proposal for a customer to approve digitally, before it becomes an Order.", "Create Quotation"];
const LIST_HI = ["ऑर्डर बनने से पहले, ग्राहक की डिजिटल मंज़ूरी के लिए कीमत वाला प्रस्ताव भेजें।", "कोटेशन बनाएँ"];
const DETAIL_EN = ["Send Quotation", "Mark Expired", "Who this quotation is for.", "Quotation Summary"];
const DETAIL_HI = ["कोटेशन भेजें", "एक्सपायर मार्क करें", "यह कोटेशन किसके लिए है।", "कोटेशन सारांश"];
const NEW_EN = ["A priced proposal you can send to a customer for digital approval.", "Build Menu", "Customer Details"];
const NEW_HI = ["कीमत वाला प्रस्ताव, जिसे ग्राहक की डिजिटल मंज़ूरी के लिए भेज सकते हैं।", "मेन्यू बनाएँ", "ग्राहक की जानकारी"];
const NO_VENUE_HI = "वेन्यू की जगह ज़रूरी है।";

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

test("the quotations list, a draft and the new form in English and Hindi: words, raw keys, 375 px", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-quote-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { complete, customerName } = await seedQuotations(email);
  const views: [string, string[], string[]][] = [
    ["/quotations", LIST_EN, LIST_HI],
    [`/quotations/${complete}`, DETAIL_EN, DETAIL_HI],
    ["/quotations/new", NEW_EN, NEW_HI],
  ];

  // English: today's words, word for word; how far each view scrolls sideways at 375 px.
  const overflow: number[] = [];
  for (const [url, en] of views) {
    await open(page, url);
    await expectAll(page, en);
    await expectNoRawKeys(page);
    await page.setViewportSize({ width: 375, height: 812 });
    overflow.push(await sidewaysOverflow(page));
  }

  // Hindi: the drafts, none of the English they replace; the customer's name stays as typed.
  await setUserLocale(email, "hi");
  for (const [i, [url, en, hi]] of views.entries()) {
    await open(page, url);
    await expectAll(page, hi);
    await expectNone(page, en);
    await expectNoRawKeys(page);
    if (url.includes(complete)) await expectAll(page, [`${customerName} के लिए कोटेशन`]);
    await expectNoSidewaysScroll(page, overflow[i]);
  }
});

test("in Hindi: no venue is refused in Hindi by the form and by the server; Send moves a complete draft to Sent", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-quote-act-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { complete, noVenue } = await seedQuotations(email);
  await setUserLocale(email, "hi");

  // The form's own check on Save.
  await open(page, `/quotations/${noVenue}`);
  await page.getByRole("button", { name: "बदलाव सेव करें" }).click();
  await expect(page.locator("main").getByRole("alert").first()).toHaveText(NO_VENUE_HI);

  // The server's check on Send (the stored quotation has no venue): refused before anything goes out, still a Draft.
  await open(page, `/quotations/${noVenue}`);
  await page.getByRole("button", { name: "कोटेशन भेजें", exact: true }).click();
  await expect(page.locator("main").getByText(NO_VENUE_HI).first()).toBeVisible();
  await expect(page.locator("main").getByText("ड्राफ़्ट", { exact: true }).first()).toBeVisible();

  // A complete draft: Send moves it to Sent; the customer has no email, so the notice says so, in Hindi.
  await open(page, `/quotations/${complete}`);
  await page.getByRole("button", { name: "कोटेशन भेजें", exact: true }).click();
  await expect(page.locator("main").getByText("भेजा गया मार्क किया, पर इस ग्राहक का ईमेल पता नहीं है। लिंक कॉपी करें या WhatsApp पर भेजें।")).toBeVisible();
  await expect(page.locator("main").getByText("भेजा गया", { exact: true }).first()).toBeVisible();
});
