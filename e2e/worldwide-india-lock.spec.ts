import { test, expect } from "@playwright/test";
import { cleanupOnboardingTestUser, seedIndiaLockOrder } from "./db";
import { signUpCaterer } from "./auth-helpers";

/**
 * Worldwide step 0 (T0.5): India's output is locked while the app learns other countries. One order with fixed money and dates; the invoice, the receipt
 * and the order must keep rupees with Indian grouping, the CGST + SGST lines and "16 Dec 2026" dates. A failure here means a worldwide step changed what
 * a live Indian kitchen sees: only update an expected string for a deliberate India change.
 */

const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

test("India output stays as it is: invoice, receipt and order", async ({ page }) => {
  test.setTimeout(180_000);
  const email = `e2e-india-lock-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  await signUpCaterer(page, email, { firstName: "India", lastName: "Lock", phone: "9800000077" });
  const { orderId, invoiceId, receiptId } = await seedIndiaLockOrder(email);

  // Invoice: Indian grouping, GST split in two halves, the price-includes-GST note, Indian dates.
  await page.goto(`/invoices/${invoiceId}`);
  const invoice = page.getByTestId("invoice-paper");
  await expect(invoice).toContainText("INV-LOCK-1");
  await expect(invoice).toContainText("GSTIN 29ABCDE1234F1Z5");
  await expect(invoice).toContainText("16 Dec 2026");
  await expect(invoice).toContainText("31 Dec 2026");
  await expect(invoice).toContainText("₹1,13,095.24");
  await expect(invoice).toContainText("₹1,25,000.00");
  await expect(invoice).toContainText("₹1,19,047.62");
  await expect(invoice).toContainText("CGST 2.5%");
  await expect(invoice).toContainText("SGST 2.5%");
  await expect(invoice).toContainText("₹2,976.19");
  await expect(invoice).toContainText("Prices include GST.");
  await expect(page.getByTestId("invoice-balance")).toContainText("₹1,00,000.00");

  // Receipt for the advance.
  await page.goto(`/invoices/${receiptId}`);
  const receipt = page.getByTestId("invoice-paper");
  await expect(receipt).toContainText("RCT-LOCK-1");
  await expect(receipt).toContainText("RECEIPT");
  await expect(receipt).toContainText("16 Dec 2026");
  await expect(receipt).toContainText("₹25,000.00");
  await expect(receipt).toContainText("₹23,809.52");
  await expect(receipt).toContainText("₹595.24");

  // Order: the event date in the Indian style.
  await page.goto(`/orders/${orderId}`);
  await expect(page.getByText("16 Dec 2026").first()).toBeVisible();
});
