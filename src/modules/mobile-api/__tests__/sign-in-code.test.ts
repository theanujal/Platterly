import { describe, it, expect, afterEach, vi } from "vitest";

// Real users, members and code rows. The senders are stood in for, so nothing is ever sent from a test; what was sent is what these tests read.
const sent = vi.hoisted(() => ({ emails: [] as { to: string; subject: string; html: string }[], whatsapps: [] as { to: string; template: { name: string; params: string[] } }[], approved: [] as string[] }));
vi.mock("@/lib/notifications/email/zeptomail", () => ({
  sendEmail: async (m: { to: string; subject: string; html: string }) => (sent.emails.push(m), { status: "sent", providerMessageId: null }),
}));
vi.mock("@/lib/notifications/whatsapp/wacrm", () => ({
  wacrmConfig: () => ({ baseUrl: "http://wacrm.test", apiKey: "k", approvedTemplates: sent.approved, templateLanguage: "en_US" }),
  sendWacrmMessage: async (_c: unknown, m: { to: string; template: { name: string; params: string[] } }) => (sent.whatsapps.push(m), { status: "sent", providerMessageId: "w1", to: m.to }),
}));

import { prisma } from "@/lib/db";
import { requestSignInCode, verifySignInCode } from "../sign-in-code";

const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  sent.emails.length = sent.whatsapps.length = sent.approved.length = 0;
  await prisma.verification.deleteMany({ where: { identifier: { startsWith: "mobile-sign-in:" }, value: { contains: "sic-test" } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function person(opts: { disabled?: boolean; phone?: string } = {}) {
  const org = await prisma.organization.create({ data: { id: `sic-test-${crypto.randomUUID()}`, name: "Code Kitchen", slug: `sic-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const user = await prisma.user.create({ data: { id: `sic-test-${crypto.randomUUID()}`, name: "Code Cook", email: `sic-${crypto.randomUUID()}@example.test`, emailVerified: true, phone: opts.phone } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role: "kitchen", createdAt: new Date(), disabledAt: opts.disabled ? new Date() : null } });
  return { org, user };
}

const codeFrom = (html: string) => html.match(/>\s*(\d{6})\s*</)?.[1] ?? null;

describe("app sign-in by code: sending", () => {
  it("emails a 6-digit code to a person in a kitchen, and stores only its hash", async () => {
    const { user } = await person();
    await requestSignInCode(`  ${user.email.toUpperCase()} `);
    expect(sent.emails).toHaveLength(1);
    expect(sent.emails[0]!.to).toBe(user.email);
    const code = codeFrom(sent.emails[0]!.html);
    expect(code).toMatch(/^\d{6}$/);
    const rows = await prisma.verification.findMany({ where: { identifier: { startsWith: "mobile-sign-in:" }, value: { contains: "sic-test" } } });
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain(code!);
  });

  it("sends nothing for an unknown email or someone whose only kitchen disabled them", async () => {
    await requestSignInCode("nobody-sic@example.test");
    const { user } = await person({ disabled: true });
    await requestSignInCode(user.email);
    expect(sent.emails).toHaveLength(0);
  });

  it("also sends the code by WhatsApp, only once the template is approved and the person has a phone", async () => {
    const { user } = await person({ phone: "+919800000153" });
    await requestSignInCode(user.email);
    expect(sent.whatsapps).toHaveLength(0);
    await prisma.verification.deleteMany({ where: { value: { contains: user.id } } });
    sent.approved.push("caterly_sign_in_code");
    await requestSignInCode(user.email);
    expect(sent.whatsapps).toEqual([{ to: "+919800000153", text: expect.any(String), template: { name: "caterly_sign_in_code", params: [codeFrom(sent.emails[1]!.html)] } }]);
  });

  it("asked again within a minute, sends nothing new: the code already sent stays valid", async () => {
    const { user } = await person();
    await requestSignInCode(user.email);
    await requestSignInCode(user.email);
    expect(sent.emails).toHaveLength(1);
  });

  it("sends at most 10 codes a day to one email, however far apart the requests are (fresh addresses each minute)", async () => {
    const { user } = await person();
    const start = Date.now();
    // Past the 1-minute cooldown each time: without a per-email limit every request makes a new code and 5 more guesses.
    for (let i = 0; i < 12; i++) await requestSignInCode(user.email, new Date(start + i * 61_000));
    expect(sent.emails).toHaveLength(10);
    // A day later the person can ask again.
    await requestSignInCode(user.email, new Date(start + 86_400_000 + 12 * 61_000));
    expect(sent.emails).toHaveLength(11);
  });
});

describe("app sign-in by code: checking", () => {
  it("gives back the person and their kitchen for the right code, once", async () => {
    const { org, user } = await person();
    await requestSignInCode(user.email);
    const code = codeFrom(sent.emails[0]!.html)!;
    expect(await verifySignInCode(user.email, code)).toEqual({ userId: user.id, organizationId: org.id });
    expect(await verifySignInCode(user.email, code)).toBeNull();
  });

  it("after 5 wrong codes the right one no longer works", async () => {
    const { user } = await person();
    await requestSignInCode(user.email);
    const code = codeFrom(sent.emails[0]!.html)!;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) expect(await verifySignInCode(user.email, wrong)).toBeNull();
    expect(await verifySignInCode(user.email, code)).toBeNull();
  });

  it("counts every try even when wrong guesses arrive at the same moment", async () => {
    const { user } = await person();
    await requestSignInCode(user.email);
    const code = codeFrom(sent.emails[0]!.html)!;
    const wrong = code === "000000" ? "111111" : "000000";
    // Worst case: all 20 guesses have read the row before any of them writes (a barrier on the read).
    const realFind = prisma.verification.findFirst.bind(prisma.verification);
    let readers = 0;
    let release!: () => void;
    const allRead = new Promise<void>((resolve) => (release = resolve));
    const spy = vi.spyOn(prisma.verification, "findFirst").mockImplementation(((args: Parameters<typeof realFind>[0]) =>
      realFind(args).then(async (row) => {
        if (++readers === 20) release();
        await allRead;
        return row;
      })) as never);
    try {
      await Promise.all(Array.from({ length: 20 }, () => verifySignInCode(user.email, wrong)));
    } finally {
      spy.mockRestore();
    }
    expect(await prisma.verification.count({ where: { value: { contains: user.id } } })).toBe(0);
    expect(await verifySignInCode(user.email, code)).toBeNull();
  });

  it("the right code still works after 4 wrong ones", async () => {
    const { org, user } = await person();
    await requestSignInCode(user.email);
    const code = codeFrom(sent.emails[0]!.html)!;
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect(await verifySignInCode(user.email, wrong)).toBeNull();
    expect(await verifySignInCode(user.email, code)).toEqual({ userId: user.id, organizationId: org.id });
  });

  it("refuses a code older than 10 minutes", async () => {
    const { user } = await person();
    await requestSignInCode(user.email, new Date(Date.now() - 11 * 60_000));
    expect(await verifySignInCode(user.email, codeFrom(sent.emails[0]!.html)!)).toBeNull();
  });

  it("refuses when the person was disabled after the code was sent", async () => {
    const { user } = await person();
    await requestSignInCode(user.email);
    await prisma.member.updateMany({ where: { userId: user.id }, data: { disabledAt: new Date() } });
    expect(await verifySignInCode(user.email, codeFrom(sent.emails[0]!.html)!)).toBeNull();
  });
});
