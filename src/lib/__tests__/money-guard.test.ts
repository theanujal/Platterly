import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// W4 guard: a kitchen's money comes from packages/contract/src/money.ts, never from a written-in rupee.
const ALLOWED = new Set([
  // The money and country files themselves.
  "packages/contract/src/money.ts",
  "packages/contract/src/country.ts",
  "src/lib/format/locale.ts",
  // Platterly's own plan money, INR until W9 (W4 decision 1).
  "src/app/(app)/settings/(sections)/integration/public-menu-link/_components/order-stand-section.tsx",
  "src/app/(app)/settings/(sections)/subscription/page.tsx",
  "src/modules/subscriptions/limits.ts",
  "src/modules/subscriptions/trial-plan.ts",
  // Razorpay takes INR only until W8.
  "src/modules/payments/razorpay.ts",
  "src/modules/payments/payment-settings.ts",
  "src/app/pay/[token]/_components/pay-client.tsx",
  // Ops platform reports add all kitchens together in rupees; split by currency in W7.
  "src/modules/ops-link/reports.ts",
  // Headers are written with ₹ and swapped for the kitchen's symbol when the sheet is built.
  "src/modules/reports/export-sheets.ts",
  // percent() groups with en-IN, which reads the same as the other locales below 100,000%.
  "src/modules/invoices/invoice-format.ts",
]);

// The rupee icon too (#201): a price field takes MoneyIcon.
const FORBIDDEN = /₹|Rs\. |currency: ?"INR"|toLocaleString\("en-IN"|[{<]IndianRupee/;

// Comments may mention rupees, and a [₹$£…] class is a parser reading any currency.
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\/|(?<!:)\/\/.*/g, "").replace(/\[\^?₹\$£[^\]]*\]/g, "");

const files = ["src", "packages/contract"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .map((file) => `${root}/${file}`)
    .filter((file) => /\.tsx?$/.test(file) && !/(__tests__|node_modules)\/|\.test\./.test(file)),
);

describe("money guard", () => {
  it("finds no written-in rupee outside the allowed files", () => {
    expect(files.length).toBeGreaterThan(200);
    const hits = files
      .filter((file) => !ALLOWED.has(file))
      .flatMap((file) => code(readFileSync(file, "utf8")).split("\n").filter((line) => FORBIDDEN.test(line)).map((line) => `${file}: ${line.trim()}`));
    expect(hits).toEqual([]);
  });
});
