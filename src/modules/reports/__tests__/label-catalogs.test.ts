import { describe, it, expect } from "vitest";
import en from "../../../../packages/messages/en.json";
import { EXPENSE_CATEGORY_LABEL } from "@/modules/expenses/profitability";
import { VISIT_SOURCE_LABEL } from "@/modules/storefront-visits/visit-math";
import { PAYABLE_BUCKET_KEYS, PAYABLE_BUCKETS, RECEIVABLE_BUCKET_KEYS, RECEIVABLE_BUCKETS } from "@/modules/reports/finance-math";
import { CHANNEL_LABEL, DEVICE_LABEL } from "@/modules/reports/storefront-math";

/** The app translates the codes the server sends; its English must be the server's English word for word, or the English app would change. */
describe("label catalogs match the server's English labels", () => {
  const catalog = en as unknown as Record<string, Record<string, string>>;
  it("expense categories", () => expect(catalog.expenseCategory).toEqual(EXPENSE_CATEGORY_LABEL));
  it("receivable and payable buckets, under their codes", () => {
    expect(catalog.receivableBucket).toEqual(Object.fromEntries(RECEIVABLE_BUCKET_KEYS.map((k, i) => [k, RECEIVABLE_BUCKETS[i]])));
    expect(catalog.payableBucket).toEqual(Object.fromEntries(PAYABLE_BUCKET_KEYS.map((k, i) => [k, PAYABLE_BUCKETS[i]])));
  });
  it("visit sources, plus the two rows with no source", () =>
    expect(catalog.visitSource).toEqual({ ...VISIT_SOURCE_LABEL, BEFORE_TRACKING: "Before tracking", UNKNOWN_WEBSITE: "Unknown website" }));
  it("devices and order channels", () => {
    expect(catalog.visitDevice).toEqual(DEVICE_LABEL);
    expect(catalog.orderChannel).toEqual(CHANNEL_LABEL);
  });
});
