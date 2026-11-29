import { describe, it, expect, afterEach, vi } from "vitest";
import { customerIdFromUnsubscribeToken, unsubscribeUrl } from "@/lib/notifications/unsubscribe";

describe("unsubscribe links", () => {
  const token = (id: string) => unsubscribeUrl(id).split("/unsubscribe/")[1];

  it("round-trips a customer id", () => {
    expect(customerIdFromUnsubscribeToken(token("cust_123"))).toBe("cust_123");
  });

  it("rejects an edited id, an edited signature and garbage", () => {
    const valid = token("cust_123");
    expect(customerIdFromUnsubscribeToken(valid.replace("cust_123", "cust_999"))).toBeNull();
    expect(customerIdFromUnsubscribeToken(`${valid.slice(0, -1)}${valid.endsWith("a") ? "b" : "a"}`)).toBeNull();
    expect(customerIdFromUnsubscribeToken("nonsense")).toBeNull();
    expect(customerIdFromUnsubscribeToken("")).toBeNull();
    expect(customerIdFromUnsubscribeToken(".abc")).toBeNull();
  });
});

// F14 (security review 2026-11-23): production never signs links with the hard-coded development secret.
describe("unsubscribe secret in production", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses to sign when no secret is set", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("UNSUBSCRIBE_SECRET", undefined);
    vi.stubEnv("BETTER_AUTH_SECRET", undefined);
    expect(() => unsubscribeUrl("cust_123")).toThrow(/UNSUBSCRIBE_SECRET/);
  });
});
