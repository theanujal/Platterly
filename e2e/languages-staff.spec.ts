import { test, expect, type Page } from "@playwright/test";
import { cleanupOnboardingTestUser, getDispatchStatus, seedOrderWithEvent, setOrderStatus } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, expectNoSidewaysScroll, setUserLocale, sidewaysOverflow } from "./language-helpers";

/**
 * Languages L2, Staff area: the Staff page, an event's staffing page and the order's Staffing tab in the person's chosen language. English
 * shows today's words exactly, Hindi shows the Hindi drafts and none of the English they replaced, no catalog key shows raw, and at 375 px
 * Hindi scrolls sideways no more than English. In Hindi, a staff member added through the drawer is listed, and picking the Hindi
 * "On the way" in Dispatch status saves DISPATCHED. Vehicle types and role names stay English (Sharath, 2026-12-22).
 * Production stays English only (`READY`); these run on the dev server, which offers every language.
 *
 * The seeded order is APPROVED with one event 3 days away, so it is on the Staff page's 3-day list and its logistics is still closed.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

const DESKTOP = { width: 1280, height: 900 };

/** The English each view shows today (Task 0 baselines), and the Hindi drafts that replace it. */
const STAFF_EN = ["Manage operational staff and track staffing readiness for upcoming events.", "Upcoming Events (Next 3 Days)", "Operational Staff", "Team Members with Access"];
const STAFF_HI = ["ऑपरेशनल स्टाफ़ संभालें और आने वाले इवेंट के लिए स्टाफ़िंग की तैयारी पर नज़र रखें।", "आने वाले इवेंट (अगले 3 दिन)", "ऑपरेशनल स्टाफ़", "एक्सेस वाले टीम सदस्य"];
const CARDS_EN = ["Assign the event manager and enter the number of people needed for cooking, serving and setup.", "Staff Count", "Logistics opens once the order is sent to the kitchen."];
const CARDS_HI = ["इवेंट मैनेजर चुनें और खाना बनाने, परोसने और सेटअप के लिए ज़रूरी लोगों की संख्या डालें।", "स्टाफ़ की संख्या", "ऑर्डर किचन को भेजे जाने के बाद लॉजिस्टिक्स खुलेगा।"];
const STAFFING_TAB = { en: "Staffing & Logistics", hi: "स्टाफ़ और लॉजिस्टिक्स" };

async function open(page: Page, url: string, tab?: string) {
  await page.setViewportSize(DESKTOP);
  await page.goto(url);
  await expect(page.locator("main")).toBeVisible();
  if (tab) {
    await page.getByRole("tab", { name: tab, exact: true }).click();
    await expect(page.getByTestId("staffing-counts-card")).toBeVisible();
  }
}

async function expectAll(page: Page, phrases: string[]) {
  for (const phrase of phrases) await expect(page.locator("main").getByText(phrase, { exact: true }).first(), phrase).toBeVisible();
}

async function expectNone(page: Page, phrases: string[]) {
  const text = await page.locator("main").innerText();
  for (const phrase of phrases) expect(text, phrase).not.toContain(phrase);
}

test("the Staff page, an event's staffing page and the order's Staffing tab in English and Hindi: words, raw keys, 375 px", async ({ page }) => {
  test.setTimeout(300_000);
  const email = `e2e-lang-staff-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { orderId, orderNumber } = await seedOrderWithEvent(email);
  const eventId = orderId.replace(/^ord_/, "ev_"); // seedOrderWithEvent names the event after the order
  const views: [string, string[], string[], keyof typeof STAFFING_TAB | null][] = [
    ["/staff", STAFF_EN, STAFF_HI, null],
    [`/staff/events/${eventId}`, CARDS_EN, CARDS_HI, null],
    [`/orders/${orderId}`, CARDS_EN, CARDS_HI, "en"],
  ];

  // English: today's words, word for word; how far each view scrolls sideways at 375 px.
  const overflow: number[] = [];
  for (const [url, en, , tab] of views) {
    await open(page, url, tab ? STAFFING_TAB.en : undefined);
    await expectAll(page, en);
    await expectNoRawKeys(page);
    await page.setViewportSize({ width: 375, height: 812 });
    overflow.push(await sidewaysOverflow(page));
  }

  // Hindi: the drafts, none of the English they replace; the order number stays as typed.
  await setUserLocale(email, "hi");
  for (const [i, [url, en, hi, tab]] of views.entries()) {
    await open(page, url, tab ? STAFFING_TAB.hi : undefined);
    await expectAll(page, hi);
    await expectNone(page, en);
    await expectNoRawKeys(page);
    if (url === "/staff") await expect(page.getByRole("row", { name: new RegExp(orderNumber) })).toContainText("शुरू नहीं हुआ");
    await expectNoSidewaysScroll(page, overflow[i]);
  }
});

test("in Hindi: add a staff member through the drawer, then pick “On the way” in Dispatch status and save: DISPATCHED is stored", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-staff-act-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { orderId } = await seedOrderWithEvent(email);
  const eventId = orderId.replace(/^ord_/, "ev_");
  await setUserLocale(email, "hi");

  await open(page, "/staff");
  await page.getByRole("button", { name: "स्टाफ़ सदस्य जोड़ें" }).first().click();
  await page.getByLabel("नाम", { exact: true }).fill("Asha Rao");
  await page.getByLabel("आम ड्यूटी").click();
  await page.getByRole("option", { name: "परोसना", exact: true }).click();
  await page.getByRole("button", { name: "स्टाफ़ सदस्य जोड़ें" }).click();
  const row = page.getByRole("row", { name: /Asha Rao/ });
  await expect(row).toContainText("परोसना");
  await expect(row).toContainText("सक्रिय");

  await setOrderStatus(orderId, "SENT_TO_KITCHEN");
  await open(page, `/staff/events/${eventId}`);
  const logistics = page.getByTestId("logistics-card");
  await logistics.getByLabel("डिस्पैच स्टेटस").click();
  await page.getByRole("option", { name: "रास्ते में", exact: true }).click();
  await logistics.getByRole("button", { name: "लॉजिस्टिक्स सेव करें", exact: true }).click();
  await expect(logistics.getByText("सेव हुआ", { exact: true })).toBeVisible();
  await expect.poll(() => getDispatchStatus(orderId)).toBe("DISPATCHED");
});
