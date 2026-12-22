import { test, expect, type Page } from "@playwright/test";
import { cleanupOnboardingTestUser, seedIndiaLockOrder, setOrderStatus } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { expectNoRawKeys, expectNoSidewaysScroll, setUserLocale, sidewaysOverflow } from "./language-helpers";

/**
 * Languages L2, area 8: the invoice and payment screens in the person's chosen language. For the invoices list, an invoice, the Finance
 * (overdue payments) page and the order page's payments panel: English shows today's words exactly, Hindi shows the Hindi drafts and none
 * of the English they replaced, no catalog key shows raw, and at 375 px Hindi scrolls sideways no more than English. In Hindi, recording a
 * ₹100 cash payment on an approved order shows the server's Hindi notice, and the paid amount goes up by ₹100.00.
 * Production stays English only (`READY`); these run on the dev server, which offers every language.
 *
 * The seed (the India lock order, fixed dates, its event on 16 Dec 2026) has a GST invoice and an advance receipt. Nothing asserted here
 * depends on today's date, so the clock is not pinned. Record Only sends nothing to the customer.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

const DESKTOP = { width: 1280, height: 900 };

/** The English each view shows today (Task 0 baselines), and the Hindi drafts that replace it. */
const LIST_EN = ["Invoices and receipts for your orders. Create an invoice from an order, then record or collect the payment.", "Newest First"];
const LIST_HI = ["आपके ऑर्डर के इनवॉइस और रसीदें। ऑर्डर से इनवॉइस बनाएँ, फिर भुगतान दर्ज करें या लें।", "नए पहले"];
const DETAIL_EN = ["Download PDF", "Invoice Information", "Customer Information", "Event Details"];
const DETAIL_HI = ["PDF डाउनलोड करें", "इनवॉइस की जानकारी", "ग्राहक की जानकारी", "इवेंट का विवरण"];
const OVERDUE_EN = ["Orders whose event is over and money is still owed. Cancelled orders are left out. Record a payment here and the order drops off once it is paid in full.", "Overdue orders", "Total owed"];
const OVERDUE_HI = ["वे ऑर्डर जिनका इवेंट हो चुका है और पैसे अभी बाकी हैं। रद्द ऑर्डर शामिल नहीं हैं। यहीं भुगतान दर्ज करें, पूरा भुगतान होते ही ऑर्डर सूची से हट जाता है।", "अतिदेय ऑर्डर", "कुल बाकी"];
const PANEL_EN = ["Live totals for this order.", "Payments received for this order.", "Record Payment"];
const PANEL_HI = ["इस ऑर्डर की ताज़ा राशि।", "इस ऑर्डर के लिए मिले भुगतान।", "भुगतान दर्ज करें"];
const PRICING_TAB = { en: /Pricing & Payment/, hi: /कीमत और भुगतान/ };

async function open(page: Page, url: string, tab?: RegExp) {
  await page.setViewportSize(DESKTOP);
  await page.goto(url);
  await expect(page.locator("main")).toBeVisible();
  if (tab) {
    await page.getByRole("tab", { name: tab }).click();
    await expect(page.getByTestId("payments-panel")).toBeVisible();
  }
}

async function expectAll(page: Page, phrases: string[]) {
  for (const phrase of phrases) await expect(page.locator("main").getByText(phrase, { exact: true }).first(), phrase).toBeVisible();
}

async function expectNone(page: Page, phrases: string[]) {
  const text = await page.locator("main").innerText();
  for (const phrase of phrases) expect(text, phrase).not.toContain(phrase);
}

test("invoices, an invoice, Finance and the order's payments panel in English and Hindi: words, raw keys, 375 px", async ({ page }) => {
  test.setTimeout(300_000);
  const email = `e2e-lang-inv-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { orderId, invoiceId } = await seedIndiaLockOrder(email);
  await setOrderStatus(orderId, "APPROVED");
  const views: [string, string[], string[], keyof typeof PRICING_TAB | null][] = [
    ["/invoices", LIST_EN, LIST_HI, null],
    [`/invoices/${invoiceId}`, DETAIL_EN, DETAIL_HI, null],
    ["/overdue-payments", OVERDUE_EN, OVERDUE_HI, null],
    [`/orders/${orderId}`, PANEL_EN, PANEL_HI, "en"],
  ];

  // English: today's words, word for word; how far each view scrolls sideways at 375 px.
  const overflow: number[] = [];
  for (const [url, en, , tab] of views) {
    await open(page, url, tab ? PRICING_TAB.en : undefined);
    await expectAll(page, en);
    await expectNoRawKeys(page);
    await page.setViewportSize({ width: 375, height: 812 });
    overflow.push(await sidewaysOverflow(page));
  }

  // Hindi: the drafts, none of the English they replace; the invoice number and the customer's name stay as typed.
  await setUserLocale(email, "hi");
  for (const [i, [url, en, hi, tab]] of views.entries()) {
    await open(page, url, tab ? PRICING_TAB.hi : undefined);
    await expectAll(page, hi);
    await expectNone(page, en);
    await expectNoRawKeys(page);
    if (url.includes(invoiceId)) await expectAll(page, ["INV-LOCK-1", "Billing Customer"]);
    await expectNoSidewaysScroll(page, overflow[i]);
  }
});

test("in Hindi: recording ₹100 cash on an approved order shows the Hindi notice and the paid amount goes up by ₹100.00", async ({ page }) => {
  test.setTimeout(240_000);
  const email = `e2e-lang-inv-pay-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email);
  const { orderId } = await seedIndiaLockOrder(email);
  await setOrderStatus(orderId, "APPROVED");
  await setUserLocale(email, "hi");

  await open(page, `/orders/${orderId}`, PRICING_TAB.hi);
  const paid = page.getByTestId("paid-amount");
  await expect(paid).toHaveText("₹25,000.00");
  await page.getByTestId("payments-panel").getByRole("button", { name: "भुगतान दर्ज करें", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("#pay-amount").fill("100");
  await dialog.locator("#pay-method").click();
  await page.getByRole("option", { name: "नकद", exact: true }).click();
  // Only the shown value: the trigger's icon carries Base UI's hidden "▼" text.
  await expect(dialog.locator('#pay-method [data-slot="select-value"]')).toHaveText("नकद");
  await dialog.getByRole("button", { name: "सिर्फ़ दर्ज करें", exact: true }).click();
  await expect(page.getByTestId("payments-panel").getByRole("status")).toHaveText("भुगतान दर्ज हुआ।");
  await expect(paid).toHaveText("₹25,100.00");
});
