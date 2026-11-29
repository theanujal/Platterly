import { afterEach, describe, expect, it, vi } from "vitest";
import { decryptSecret, encryptSecret, newSigningSecret } from "@/lib/secret-box";

describe("secret box", () => {
  it("round-trips and never stores the plain text", () => {
    const secret = newSigningSecret();
    const stored = encryptSecret(secret);
    expect(stored.startsWith("v1.")).toBe(true);
    expect(stored).not.toContain(secret);
    expect(decryptSecret(stored)).toBe(secret);
  });

  it("encrypts the same secret differently each time", () => {
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("refuses a tampered or unreadable value", () => {
    const parts = encryptSecret("secret").split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptSecret(parts.join("."))).toThrow();
    expect(() => decryptSecret("nonsense")).toThrow();
  });

  it("makes long, distinct signing secrets", () => {
    const a = newSigningSecret();
    expect(a.length).toBeGreaterThan(40);
    expect(newSigningSecret()).not.toBe(a);
  });
});

// F9 (security review 2026-11-23): production needs its own key, never the sign-in secret.
describe("secret box key in production", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuses to work on BETTER_AUTH_SECRET alone", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OPS_SECRETS_KEY", "");
    vi.stubEnv("BETTER_AUTH_SECRET", "a-sign-in-secret");
    expect(() => encryptSecret("secret")).toThrow(/OPS_SECRETS_KEY/);
  });

  it("works with OPS_SECRETS_KEY", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("OPS_SECRETS_KEY", "a-dedicated-key");
    expect(decryptSecret(encryptSecret("secret"))).toBe("secret");
  });
});
