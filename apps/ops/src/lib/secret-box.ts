import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Encrypts the per-product signing secrets at rest (AES-256-GCM). The key is OPS_SECRETS_KEY (any long random string);
 * in dev it falls back to BETTER_AUTH_SECRET so nothing has to be configured. A stored value looks like
 * `v1.<iv>.<tag>.<ciphertext>` (base64url). Same format as the catering app's payment-secret box.
 */
function key(): Buffer {
  // Security review F9: production needs its own key; only dev falls back to the sign-in secret. Setting OPS_SECRETS_KEY to the
  // BETTER_AUTH_SECRET value an install used before gives the same key, so values stored earlier stay readable.
  const production = process.env.NODE_ENV === "production";
  const secret = process.env.OPS_SECRETS_KEY || (production ? undefined : process.env.BETTER_AUTH_SECRET);
  if (!secret) throw new Error(production ? "OPS_SECRETS_KEY must be set in production to store product secrets." : "OPS_SECRETS_KEY (or BETTER_AUTH_SECRET) must be set to store product secrets.");
  return createHash("sha256").update(`platterly-ops:${secret}`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== "v1" || !iv || !tag || !data) throw new Error("Unreadable stored secret.");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
}

/** A fresh signing secret, shown to the operator once. */
export function newSigningSecret(): string {
  return `opssec_${randomBytes(32).toString("base64url")}`;
}
