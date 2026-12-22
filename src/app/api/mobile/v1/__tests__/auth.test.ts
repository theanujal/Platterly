import { describe, it, expect, afterEach, vi } from "vitest";

// next.config.ts turns on experimental.authInterrupts; Next passes it as this flag (forbidden() refuses to run without it).
vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer), real sessions, members and code rows. Stood in for: Next's request scope (headers() answers with the request under test) and the
// email sender (the code is read from what would have been sent; nothing is sent from a test).
const current = vi.hoisted(() => ({ headers: new Headers(), emails: [] as { to: string; html: string }[] }));
vi.mock("@/lib/notifications/email/zeptomail", () => ({ sendEmail: async (m: { to: string; html: string }) => (current.emails.push(m), { status: "sent", providerMessageId: null }) }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { POST as sendCode } from "../auth/code/route";
import { POST as verify } from "../auth/verify/route";
import { GET as me } from "../me/route";
import { POST as signOut } from "../auth/sign-out/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  current.emails.length = 0;
  await prisma.verification.deleteMany({ where: { identifier: { startsWith: "mobile-sign-in:" }, value: { contains: "mob-test" } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

async function kitchenOwner() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Test Kitchen", slug: `mob-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const user = await prisma.user.create({ data: { id: `mob-test-${crypto.randomUUID()}`, name: "Mobile Owner", email: `mob-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role: "owner", createdAt: new Date() } });
  return { org, user, member };
}

const post = (route: typeof sendCode, path: string, body: unknown) => {
  current.headers = new Headers({ "content-type": "application/json" });
  return route(new Request(`http://catering.localhost/api/mobile/v1/auth/${path}`, { method: "POST", headers: current.headers, body: JSON.stringify(body) }), undefined);
};

/** The app's sign-in: ask for a code, read it from the email, send it back. */
async function signIn(email: string) {
  await post(sendCode, "code", { email });
  const code = current.emails.at(-1)?.html.match(/>\s*(\d{6})\s*</)?.[1] ?? "";
  return post(verify, "verify", { email, code });
}

async function getMe(token?: string) {
  current.headers = new Headers(token ? { authorization: `Bearer ${token}` } : {});
  return me(new Request("http://catering.localhost/api/mobile/v1/me", { headers: current.headers }), undefined);
}

describe("mobile sign-in by code, and the bearer session", () => {
  it("asking for a code answers the same for a known and an unknown email (never reveals who has an account)", async () => {
    const { user } = await kitchenOwner();
    const known = await post(sendCode, "code", { email: user.email });
    const unknown = await post(sendCode, "code", { email: "nobody-mob@example.test" });
    expect([known.status, unknown.status]).toEqual([200, 200]);
    expect(await unknown.json()).toEqual(await known.json());
    expect(current.emails.map((m) => m.to)).toEqual([user.email]);
  });

  it("the right code gives a token that signs the app in as that person, in that business", async () => {
    const { org, user } = await kitchenOwner();
    const res = await signIn(user.email);
    expect(res.status).toBe(200);
    const { token } = await res.json();
    expect(typeof token).toBe("string");
    const session = await prisma.session.findFirst({ where: { token } });
    expect(session).toMatchObject({ userId: user.id, activeOrganizationId: org.id, userAgent: "caterly-mobile" });

    const who = await getMe(token);
    expect(who.status).toBe(200);
    expect(await who.json()).toMatchObject({ user: { id: user.id, email: user.email, name: "Mobile Owner" }, organization: { id: org.id, name: "Mobile Test Kitchen", countryCode: "IN", currency: "INR" }, role: "owner" });
  });

  it("/me returns a foreign kitchen's country and currency (worldwide W2)", async () => {
    const { org, user } = await kitchenOwner(); // a throwaway org: afterEach deletes it, so no reset is needed
    await prisma.organization.update({ where: { id: org.id }, data: { countryCode: "US", currency: "USD" } });
    const { token } = await (await signIn(user.email)).json();
    expect((await (await getMe(token)).json()).organization).toMatchObject({ countryCode: "US", currency: "USD" });
  });

  it("refuses a wrong code with 400 invalid_code", async () => {
    const { user } = await kitchenOwner();
    await post(sendCode, "code", { email: user.email });
    const res = await post(verify, "verify", { email: user.email, code: "nope" });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "invalid_code" } });
  });

  it("answers 401 signed_out with no token, and after the session is revoked", async () => {
    expect((await getMe()).status).toBe(401);
    const { org, user } = await kitchenOwner();
    const { token } = await (await signIn(user.email)).json();
    await prisma.session.deleteMany({ where: { token } });
    const res = await getMe(token);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "signed_out" } });
  });

  it("answers 403 forbidden for a disabled teammate", async () => {
    const { org, user, member } = await kitchenOwner();
    const { token } = await (await signIn(user.email)).json();
    await prisma.member.update({ where: { id: member.id }, data: { disabledAt: new Date() } });
    const res = await getMe(token);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  it("answers 401 signed_out after a Platform back-channel logout of that person", async () => {
    const { BACKCHANNEL_LOGOUT_EVENT } = await import("@platterly/platform-contract");
    const { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } = await import("jose");
    const { PLATFORM_CLIENT_ID, PLATFORM_PROVIDER_ID, platformIssuer } = await import("@/lib/platform/config");
    const { handlePlatformLogout } = await import("@/lib/platform/logout");
    const { user } = await kitchenOwner();
    await prisma.account.create({ data: { id: `${user.id}-platform`, accountId: `sub-${user.id}`, providerId: PLATFORM_PROVIDER_ID, userId: user.id } });
    const { token } = await (await signIn(user.email)).json();
    expect((await getMe(token)).status).toBe(200);

    const pair = await generateKeyPair("EdDSA", { extractable: true });
    const key = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "EdDSA" }] });
    const jti = `mob-test-${crypto.randomUUID()}`;
    const logoutToken = await new SignJWT({ sub: `sub-${user.id}`, jti, events: { [BACKCHANNEL_LOGOUT_EVENT]: {} } })
      .setProtectedHeader({ alg: "EdDSA", kid: "k1", typ: "logout+jwt" })
      .setIssuer(platformIssuer())
      .setAudience(PLATFORM_CLIENT_ID)
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(pair.privateKey);
    expect(await handlePlatformLogout({ db: prisma, body: new URLSearchParams({ logout_token: logoutToken }).toString(), key })).toMatchObject({ status: 200 });
    await prisma.verification.deleteMany({ where: { identifier: `platform-logout-jti:${jti}` } });

    const res = await getMe(token);
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { code: "signed_out" } });
  });

  it("answers 403 forbidden once the person is removed from the team", async () => {
    const { user, member } = await kitchenOwner();
    const { token } = await (await signIn(user.email)).json();
    await prisma.member.delete({ where: { id: member.id } });
    const res = await getMe(token);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: { code: "forbidden" } });
  });

  it("answers 403 organization_locked when the plan has ended: the owner is sent to the website, staff to their Admin", async () => {
    const { org, user } = await kitchenOwner();
    const cook = await prisma.user.create({ data: { id: `mob-test-${crypto.randomUUID()}`, name: "Mobile Cook", email: `mob-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(cook.id);
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: cook.id, role: "kitchen", createdAt: new Date() } });
    const ownerToken = (await (await signIn(user.email)).json()).token;
    const cookToken = (await (await signIn(cook.email)).json()).token;
    const plan = await prisma.subscriptionPlan.create({ data: { code: `mob-test-${crypto.randomUUID()}`, name: "Mobile Test Trial" } });
    planIds.push(plan.id);
    await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "TRIALING", trialEndsAt: new Date(Date.now() - 86_400_000) } });

    const owner = await getMe(ownerToken);
    expect(owner.status).toBe(403);
    expect(await owner.json()).toMatchObject({ error: { code: "organization_locked", message: "Manage your business account on the Caterly web dashboard." } });
    const staff = await getMe(cookToken);
    expect(staff.status).toBe(403);
    expect(await staff.json()).toMatchObject({ error: { code: "organization_locked", message: "This business's plan has ended. Ask your Admin." } });
  });

  it("the owner switches location with the x-caterly-location header; a teammate's header and another kitchen's location are ignored", async () => {
    const { setMultiLocationEnabled, addLocation } = await import("@/modules/locations/locations");
    const { org, user } = await kitchenOwner();
    const plan = await prisma.subscriptionPlan.create({ data: { code: `mob-test-${crypto.randomUUID()}`, name: "Mobile Test Multi", multiLocation: true } });
    planIds.push(plan.id);
    await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
    await setMultiLocationEnabled(org.id, true, user.id);
    const second = await addLocation(org.id, "Second Kitchen", user.id);
    const elsewhere = await kitchenOwner();
    const cook = await prisma.user.create({ data: { id: `mob-test-${crypto.randomUUID()}`, name: "Mobile Cook", email: `mob-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(cook.id);
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: cook.id, role: "kitchen", createdAt: new Date() } });
    const ownerToken = (await (await signIn(user.email)).json()).token;
    const cookToken = (await (await signIn(cook.email)).json()).token;

    const location = async (token: string, wanted?: string) => {
      current.headers = new Headers({ authorization: `Bearer ${token}`, ...(wanted ? { "x-caterly-location": wanted } : {}) });
      const res = await me(new Request("http://catering.localhost/api/mobile/v1/me", { headers: current.headers }), undefined);
      return (await res.json()).location;
    };
    const all = await location(ownerToken);
    expect(all).toMatchObject({ enabled: true, locationId: null, locked: false, canSwitch: true });
    expect(all.options.map((o: { name: string }) => o.name)).toEqual(["Main", "Second Kitchen"]);
    expect((await location(ownerToken, second.id)).locationId).toBe(second.id);
    expect((await location(ownerToken, "not-a-location")).locationId).toBeNull();
    const otherKitchen = await prisma.kitchen.create({ data: { organizationId: elsewhere.org.id, branchId: (await prisma.branch.create({ data: { organizationId: elsewhere.org.id, name: "B", isDefault: true } })).id, name: "Theirs" } });
    expect((await location(ownerToken, otherKitchen.id)).locationId).toBeNull();
    expect(await location(cookToken, second.id)).toMatchObject({ enabled: true, locationId: null, canSwitch: false });
  });

  it("sign-out ends only this app's session: the token stops working, the person's other sessions stay", async () => {
    const { org, user } = await kitchenOwner();
    const { token } = await (await signIn(user.email)).json();
    const other = await prisma.session.create({ data: { id: crypto.randomUUID(), token: crypto.randomUUID(), userId: user.id, activeOrganizationId: org.id, expiresAt: new Date(Date.now() + 86_400_000) } });
    current.headers = new Headers({ authorization: `Bearer ${token}` });
    const res = await signOut(new Request("http://catering.localhost/api/mobile/v1/auth/sign-out", { method: "POST", headers: current.headers }), undefined);
    expect(res.status).toBe(200);
    expect((await getMe(token)).status).toBe(401);
    expect(await prisma.session.findFirst({ where: { id: other.id } })).not.toBeNull();
  });

  it("a web response that sets the session cookie never carries the token in a header", async () => {
    const { auth } = await import("@/lib/auth/auth");
    const bearerPlugin = auth.options.plugins?.find((p) => p.id === "bearer");
    expect(bearerPlugin).toBeDefined();
    expect((bearerPlugin?.hooks as { after?: unknown[] } | undefined)?.after ?? []).toHaveLength(0);
  });
});
