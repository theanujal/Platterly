import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { EnquiryLeadSource, QuotationStatus } from "@/generated/prisma/enums";
import { WIZARD_STEPS } from "@/modules/menu-approvals/storefront-draft-constants";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { CUSTOMERS_NAMESPACES } from "../customers-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;

describe("customers text (L2 area 6)", () => {
  it("keeps the page titles", () => {
    expect(messages.customers.meta).toEqual({ list: "Customers — Caterly", detail: "Customer — Caterly" });
  });

  it("has a lead-source catalog with today's labels for every enum value", () => {
    expect(messages.leadSource).toEqual({
      STOREFRONT: "Public Menu Link",
      MANUAL_ENTRY: "Manual Entry",
      REFERRAL: "Referral",
      WEBSITE: "Website",
      SOCIAL_MEDIA: "Social Media",
      ADVERTISEMENT: "Advertisement",
      COLD_CALL: "Cold Call",
      NETWORKING: "Networking",
      OTHER: "Other",
    });
    expect(Object.keys(messages.leadSource).sort()).toEqual(Object.values(EnquiryLeadSource).sort());
  });

  // The quotations page's former STATUS_LABEL, word for word (the page now reads this catalog).
  it("has a quotation-status catalog equal to the quotations page's labels", () => {
    expect(messages.quotationStatus).toEqual({ DRAFT: "Draft", SENT: "Sent", VIEWED: "Viewed", CHANGES_REQUESTED: "Changes Requested", ACCEPTED: "Accepted", REJECTED: "Rejected", EXPIRED: "Expired" });
    expect(Object.keys(messages.quotationStatus).sort()).toEqual(Object.values(QuotationStatus).sort());
  });

  it("has a storefront-step catalog equal to the wizard's step labels", () => {
    expect(messages.storefrontStep).toEqual(Object.fromEntries(WIZARD_STEPS.map((s) => [s.key, s.label])));
  });

  it("gives the customers pages their namespaces and nothing from other areas", () => {
    expect(CUSTOMERS_NAMESPACES).toEqual(["customers", "leadSource"]);
    const picked = areaMessages(messages, CUSTOMERS_NAMESPACES);
    for (const ns of CUSTOMERS_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("orders");
    expect(picked).not.toHaveProperty("dashboard");
    expect(areaMessages(messages, ORDERS_NAMESPACES)).not.toHaveProperty("customers");
  });

  // Every date in the area goes through customer-format.ts (English keeps today's en-GB/en-US calls there).
  it("leaves no 'en-IN', 'en-GB' or 'en-US' in the area except customer-format.ts", () => {
    const root = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = walk(root)
      .filter((f) => !f.endsWith("customer-format.ts"))
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      .filter(({ line }) => /"en-(IN|GB|US)"/.test(line));
    expect(offenders.map(({ f, i }) => `${f.split("/customers/")[1]}:${i + 1}`)).toEqual([]);
  });
});
