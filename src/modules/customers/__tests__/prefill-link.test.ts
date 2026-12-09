import { describe, it, expect } from "vitest";
import { customerIdFromPrefillToken, prefillMenuUrl, PREFILL_LINK_DAYS } from "@/modules/customers/prefill-link";

const DAY = 24 * 60 * 60 * 1000;
const token = (url: string) => new URL(url).searchParams.get("c")!;

describe("pre-filled menu links (Send Menu on WhatsApp)", () => {
  const now = new Date("2026-12-10T10:00:00Z");

  it("adds a signed code for the customer to the menu link and reads it back", () => {
    const url = prefillMenuUrl("https://catering.platterly.in/kitchen", "cust_123", now);
    expect(url.startsWith("https://catering.platterly.in/kitchen?c=")).toBe(true);
    expect(url).not.toContain("@");
    expect(customerIdFromPrefillToken(token(url), now)).toBe("cust_123");
  });

  it(`works for ${PREFILL_LINK_DAYS} days, then stops`, () => {
    const t = token(prefillMenuUrl("https://x.test/k", "cust_123", now));
    expect(customerIdFromPrefillToken(t, new Date(now.getTime() + (PREFILL_LINK_DAYS - 1) * DAY))).toBe("cust_123");
    expect(customerIdFromPrefillToken(t, new Date(now.getTime() + (PREFILL_LINK_DAYS + 1) * DAY))).toBeNull();
  });

  it("refuses an edited customer id, an edited expiry, an edited signature and garbage", () => {
    const t = token(prefillMenuUrl("https://x.test/k", "cust_123", now));
    const [id, exp, sig] = t.split(".");
    expect(customerIdFromPrefillToken(`cust_124.${exp}.${sig}`, now)).toBeNull();
    expect(customerIdFromPrefillToken(`${id}.${Number(exp) + 100}.${sig}`, now)).toBeNull();
    expect(customerIdFromPrefillToken(`${id}.${exp}.${sig.slice(0, -1)}A`, now)).toBeNull();
    for (const bad of ["", "abc", "a.b", "a.b.c.d", `${id}..${sig}`]) expect(customerIdFromPrefillToken(bad, now)).toBeNull();
  });
});
