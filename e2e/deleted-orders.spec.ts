import { test, expect } from "@playwright/test";
import { cleanupOnboardingTestUser, seedCalendarFixtures } from "./db";
import { signUpCaterer } from "./auth-helpers";
import { isoDay } from "./date-helpers";

/**
 * #220: a deleted order leaves Orders and the Calendar, waits on the Deleted orders page, and comes back from there on a new date.
 * A two-day order, so the second day has to move with the first.
 */
const cleanupEmails: string[] = [];

test.afterEach(async () => {
  const email = cleanupEmails.pop();
  if (email) await cleanupOnboardingTestUser(email);
});

const dayName = (iso: string) => String(Number(iso.slice(8)));

test("delete an order, find it in Deleted orders, recall it on a new date", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `e2e-deleted-${Date.now()}@example.test`;
  cleanupEmails.push(email);
  const customer = "Calendar Customer"; // the name seedCalendarFixtures gives
  const [oldStart, oldEnd, newStart, newEnd] = [isoDay(10), isoDay(11), isoDay(40), isoDay(41)];

  await signUpCaterer(page, email, { firstName: "Deleted", lastName: "Tester", phone: "9800000078" });
  await seedCalendarFixtures(email, {
    orders: [{ start: oldStart, end: oldEnd, guests: 80, status: "APPROVED" }],
    events: [{ name: "Recall Wedding", start: oldStart, end: oldEnd, orderIndex: 0 }],
  });
  const calendar = (iso: string) => page.goto(`/calendar?month=${iso.slice(0, 7)}&view=list`);

  await calendar(oldStart);
  await expect(page.getByText(customer).first()).toBeVisible();

  // --- Delete, from the order's own page ---
  await page.goto("/orders");
  await page.getByRole("link", { name: customer }).click();
  await expect(page).toHaveURL(/\/orders\/[^/]+$/);
  const orderUrl = new URL(page.url()).pathname;
  const box = page.getByRole("alertdialog");
  await expect(async () => {
    await page.getByRole("button", { name: "Delete Order" }).click({ timeout: 3_000 });
    await expect(box).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await expect(box).toContainText("It moves to Deleted Orders. You can recall it from there with a new event date.");
  await box.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/orders$/);
  await expect(page.getByText("No orders yet.")).toBeVisible();
  await calendar(oldStart);
  await expect(page.getByRole("heading", { name: "Calendar" }).first()).toBeVisible();
  await expect(page.getByText(customer)).toHaveCount(0);
  await expect(page.getByText("Recall Wedding")).toHaveCount(0);
  await page.goto(orderUrl);
  await expect(page.getByText("This page could not be found.")).toBeVisible();

  // --- Deleted orders: the list, then the read-only page ---
  await page.goto("/orders");
  await page.locator('a[href="/orders/deleted"]').click();
  await expect(page).toHaveURL(/\/orders\/deleted$/);
  await expect(page.getByRole("row").filter({ hasText: customer })).toContainText("by Deleted Tester");
  await page.getByRole("link", { name: customer }).click();
  await expect(page.getByText("This order is read-only.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Save changes|Delete Order/ })).toHaveCount(0);

  // --- Recall on a new date ---
  await expect(async () => {
    await page.getByRole("button", { name: "Recall" }).click({ timeout: 3_000 });
    await expect(box).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await expect(box).toContainText("The other days move along with it.");
  await expect(box.getByRole("button", { name: "Recall" })).toBeDisabled(); // no date yet
  await box.getByLabel("New event date").fill(newStart);
  await box.getByRole("button", { name: "Recall" }).click();

  // --- The same order again: open for changes, Pending Review, both days moved ---
  await expect(page).toHaveURL(new RegExp(`${orderUrl}$`));
  await expect(page.getByRole("button", { name: "Delete Order" })).toBeVisible();
  await expect(page.getByText("Pending Review").first()).toBeVisible();
  await page.goto("/orders");
  const row = page.getByRole("row").filter({ hasText: customer });
  await expect(row).toContainText("Pending Review");
  await expect(row).toContainText(dayName(newStart));
  await expect(row).toContainText(dayName(newEnd));
  await page.goto("/orders/deleted");
  await expect(page.getByText("No deleted orders.")).toBeVisible();
});
