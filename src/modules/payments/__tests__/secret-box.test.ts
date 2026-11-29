import { describe, it, expect, afterEach, vi } from "vitest";
import { decryptSecret, encryptSecret } from "@/modules/payments/secret-box";

// F9 (security review 2026-11-23): a kitchen's Razorpay secrets are encrypted with their own key in production, never the sign-in secret.
describe("payment secret box key", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("in production, refuses to work on BETTER_AUTH_SECRET alone", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAYMENT_SECRETS_KEY", undefined);
    vi.stubEnv("BETTER_AUTH_SECRET", "a-sign-in-secret");
    expect(() => encryptSecret("rzp_secret")).toThrow(/PAYMENT_SECRETS_KEY/);
  });

  it("in production, works with PAYMENT_SECRETS_KEY", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAYMENT_SECRETS_KEY", "a-dedicated-key");
    expect(decryptSecret(encryptSecret("rzp_secret"))).toBe("rzp_secret");
  });

  it("the same secret value gives the same key, so setting PAYMENT_SECRETS_KEY = BETTER_AUTH_SECRET keeps old values readable", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("PAYMENT_SECRETS_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "shared-value");
    const stored = encryptSecret("rzp_secret");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("PAYMENT_SECRETS_KEY", "shared-value");
    expect(decryptSecret(stored)).toBe("rzp_secret");
  });
});
