import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions) and real user rows; only Next's request scope is stood in for.
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { resolveLocale } from "@/i18n/resolve";
import { LOCALES } from "@platterly/messages";
import { GET as me } from "../me/route";
import { PUT as putLocale } from "../me/locale/route";

const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function signedIn() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Locale Kitchen", slug: `mobl-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const id = `mobl-test-${crypto.randomUUID()}`;
  await prisma.user.create({ data: { id, name: "Mobile Locale", email: `mobl-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(id);
  await prisma.member.create({ data: { id: `${id}-${org.id}`, organizationId: org.id, userId: id, role: "owner", createdAt: new Date() } });
  const session = await (await auth.$context).internalAdapter.createSession(id, false, { activeOrganizationId: org.id, userAgent: "caterly-mobile" });
  return { userId: id, token: session.token };
}

const call = (token: string, body: unknown) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, "content-type": "application/json" });
  return putLocale(new Request("http://catering.localhost/api/mobile/v1/me/locale", { method: "PUT", headers: current.headers, body: JSON.stringify(body) }), undefined);
};

const who = async (token: string) => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return (await (await me(new Request("http://catering.localhost/api/mobile/v1/me", { headers: current.headers }), undefined)).json()) as { user: { locale: string | null } };
};

describe("PUT /api/mobile/v1/me/locale", () => {
  it("saves the app's pick on the person, so GET me and the web's language both follow it", async () => {
    const a = await signedIn();
    expect((await who(a.token)).user.locale).toBeNull();
    expect((await call(a.token, { locale: "ta" })).status).toBe(200);
    expect((await who(a.token)).user.locale).toBe("ta");
    const saved = (await prisma.user.findUniqueOrThrow({ where: { id: a.userId } })).locale;
    expect(resolveLocale({ saved, cookie: "hi", acceptLanguage: "kn-IN" }, LOCALES)).toBe("ta");
  });

  it("refuses a language Caterly doesn't have, or a body that isn't one", async () => {
    const a = await signedIn();
    for (const body of [{ locale: "fr" }, { locale: 7 }, {}, null]) expect((await call(a.token, body)).status).toBe(422);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.userId } })).locale).toBeNull();
  });

  it("refuses a language that isn't ready in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const a = await signedIn();
      expect((await call(a.token, { locale: "te" })).status).toBe(422);
      expect((await call(a.token, { locale: "en" })).status).toBe(200);
    } finally {
      vi.stubEnv("NODE_ENV", "test");
    }
  });

  it("needs a signed-in person", async () => {
    current.headers = new Headers({ "content-type": "application/json" });
    const res = await putLocale(new Request("http://catering.localhost/api/mobile/v1/me/locale", { method: "PUT", headers: current.headers, body: JSON.stringify({ locale: "ta" }) }), undefined);
    expect(res.status).toBe(401);
  });
});
