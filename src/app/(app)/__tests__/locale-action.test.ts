import { afterEach, describe, expect, it, vi } from "vitest";

// The real action against the real DB, signed in as a throwaway person; sign-in itself is stubbed.
const who = vi.hoisted(() => ({ userId: "" }));
const jar = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("@/lib/auth/require-session", () => ({
  requireSession: async () => ({ user: { id: who.userId } }),
  requireActiveOrganization: async () => ({ session: { user: { id: who.userId } }, organizationId: "" }),
  requirePermission: async () => undefined,
  canSee: async () => true,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
// The request's translations, here Malayalam for one message, so a refusal shows in the person's language.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const en = (await import("../../../../packages/messages/en.json")).default;
  const messages = { ...en, shell: { ...en.shell, language: { ...en.shell.language, unavailable: "ആ ഭാഷ ലഭ്യമല്ല." } } };
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: "ml", messages, namespace: namespace as never }) };
});
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: jar.set }), headers: async () => new Headers() }));

import { prisma } from "@/lib/db";
import { setLocaleAction } from "@/app/(app)/actions";

const userIds: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  jar.set.mockReset();
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  userIds.length = 0;
});

async function person() {
  const id = crypto.randomUUID();
  await prisma.user.create({ data: { id, name: "Locale Test", email: `${id}@localtest.com` } });
  userIds.push(id);
  return id;
}

const localeOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id }, select: { locale: true } })).locale;

describe("setLocaleAction", () => {
  it("saves the signed-in person's language and remembers it in the browser", async () => {
    who.userId = await person();
    const other = await person();
    expect(await setLocaleAction("ta")).toEqual({ ok: true });
    expect(await localeOf(who.userId)).toBe("ta");
    expect(await localeOf(other)).toBeNull();
    expect(jar.set).toHaveBeenCalledWith("NEXT_LOCALE", "ta", expect.objectContaining({ path: "/", sameSite: "lax", maxAge: 31536000 }));
  });

  it("refuses anything that is not one of the 6 languages", async () => {
    who.userId = await person();
    for (const value of ["fr", "<script>", "", "TA"]) expect(await setLocaleAction(value)).toEqual({ ok: false, error: "ആ ഭാഷ ലഭ്യമല്ല." });
    expect(await localeOf(who.userId)).toBeNull();
    expect(jar.set).not.toHaveBeenCalled();
  });

  it("refuses a language that is not ready yet on the live site", async () => {
    vi.stubEnv("NODE_ENV", "production");
    who.userId = await person();
    expect((await setLocaleAction("ta")).ok).toBe(false);
    expect(await localeOf(who.userId)).toBeNull();
    expect(await setLocaleAction("en")).toEqual({ ok: true });
  });
});
