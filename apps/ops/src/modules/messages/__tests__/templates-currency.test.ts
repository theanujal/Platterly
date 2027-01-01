// W9 Task 6: owner messages that print an amount (payment received, refund approved, auto-pay upcoming and today) name the payment's
// own currency; without a `currency` variable, or with INR, every text is exactly as before.
import { describe, expect, it } from "vitest";
import { renderTemplate, whatsappMessage } from "../templates";

const c = { businessName: "Lone Star Catering", ownerName: "Sam", productName: "Caterly", productUrl: "https://app.example" };
const cases: [string, Record<string, string | number>][] = [
  ["payment_received", { planName: "Premium", amount: 290, invoiceNumber: "FP-1", validUntil: "2 Jan 2028" }],
  ["refund_approved", { amount: 120, creditNoteNumber: "CN-1", endMode: "KEEP_TO_PERIOD_END", refundId: "rf_1" }],
  ["autopay_upcoming", { planName: "Premium", amount: 29, chargeOn: "9 Jan 2027" }],
  ["autopay_today", { planName: "Premium", amount: 29 }],
];
const html = (key: string, v: Record<string, string | number>) => {
  const r = renderTemplate(key, v, c);
  if (!r.ok) throw new Error(r.error);
  return r.value.subject + r.value.html;
};

describe("amounts in owner messages", () => {
  it("abroad: the payment's currency, no GST wording, in the email and the WhatsApp text", () => {
    for (const [key, v] of cases) {
      const usd = { ...v, currency: "USD" };
      const email = html(key, usd);
      expect(email, key).toContain(`$${v.amount}`);
      expect(email, key).not.toMatch(/₹|GST/);
      expect(whatsappMessage(key, usd, c)!.text, key).toContain(`$${v.amount}`);
    }
    expect(html("refund_approved", { ...cases[1][1], currency: "GBP" })).toContain("£120");
  });

  it("India: with INR or no currency, every text is the same as before", () => {
    for (const [key, v] of cases) {
      const before = html(key, v);
      expect(before, key).toContain(`₹${v.amount}`);
      expect(html(key, { ...v, currency: "INR" }), key).toBe(before);
      expect(whatsappMessage(key, { ...v, currency: "INR" }, c), key).toStrictEqual(whatsappMessage(key, v, c));
    }
  });
});
