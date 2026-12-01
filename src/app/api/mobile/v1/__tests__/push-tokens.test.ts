import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Real auth (bearer sessions), real token rows. Stood in for: Next's request scope, and Expo's push service (a fetch stub: nothing leaves a test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { sendAppPush } from "@/modules/notifications/app-push";
import { POST as register, DELETE as unregister } from "../push-tokens/route";
import { POST as signOut } from "../auth/sign-out/route";

const orgIds: string[] = [];
const userIds: string[] = [];
afterEach(async () => {
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Push Kitchen", slug: `mobp-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  return org;
}

async function person(organizationId: string, userId?: string) {
  const id = userId ?? `mobp-test-${crypto.randomUUID()}`;
  if (!userId) {
    await prisma.user.create({ data: { id, name: "Mobile Push", email: `mobp-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(id);
  }
  await prisma.member.upsert({ where: { id: `${id}-${organizationId}` }, create: { id: `${id}-${organizationId}`, organizationId, userId: id, role: "owner", createdAt: new Date() }, update: {} });
  const session = await (await auth.$context).internalAdapter.createSession(id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" });
  return { userId: id, token: session.token, sessionId: session.id };
}

const call = (route: typeof register, token: string, method: "POST" | "DELETE", body: unknown) => {
  current.headers = new Headers({ authorization: `Bearer ${token}`, "content-type": "application/json" });
  return route(new Request("http://catering.localhost/api/mobile/v1/push-tokens", { method, headers: current.headers, body: JSON.stringify(body) }), undefined);
};

const expoToken = () => `ExponentPushToken[${crypto.randomUUID()}]`;

describe("POST / DELETE /api/mobile/v1/push-tokens", () => {
  it("saves the phone's Expo token against this session and kitchen, moves it when another person signs in on the phone, and forgets it on DELETE", async () => {
    const org = await kitchen();
    const a = await person(org.id);
    const b = await person(org.id);
    const token = expoToken();
    expect((await call(register, a.token, "POST", { token, platform: "android" })).status).toBe(200);
    expect(await prisma.mobilePushToken.findUniqueOrThrow({ where: { token } })).toMatchObject({ userId: a.userId, organizationId: org.id, sessionId: a.sessionId, platform: "android" });
    await call(register, b.token, "POST", { token, platform: "android" });
    expect(await prisma.mobilePushToken.findUniqueOrThrow({ where: { token } })).toMatchObject({ userId: b.userId, sessionId: b.sessionId });
    // Someone else's DELETE can't remove it; the owner's can.
    await call(unregister, a.token, "DELETE", { token });
    expect(await prisma.mobilePushToken.count({ where: { token } })).toBe(1);
    await call(unregister, b.token, "DELETE", { token });
    expect(await prisma.mobilePushToken.count({ where: { token } })).toBe(0);
  });

  it("refuses anything that isn't an Expo push token or a known platform", async () => {
    const org = await kitchen();
    const a = await person(org.id);
    expect((await call(register, a.token, "POST", { token: "https://evil.example/hook", platform: "android" })).status).toBe(422);
    expect((await call(register, a.token, "POST", { token: expoToken(), platform: "windows" })).status).toBe(422);
    expect(await prisma.mobilePushToken.count({ where: { userId: a.userId } })).toBe(0);
  });

  it("signing out of the app forgets the phone's token (it belongs to the session)", async () => {
    const org = await kitchen();
    const a = await person(org.id);
    const token = expoToken();
    await call(register, a.token, "POST", { token, platform: "ios" });
    current.headers = new Headers({ authorization: `Bearer ${a.token}` });
    await signOut(new Request("http://catering.localhost/api/mobile/v1/auth/sign-out", { method: "POST", headers: current.headers }), undefined);
    expect(await prisma.mobilePushToken.count({ where: { token } })).toBe(0);
  });
});

describe("sendAppPush", () => {
  const ok = (tickets: unknown[]) => vi.fn(async () => new Response(JSON.stringify({ data: tickets }), { status: 200 }));

  it("sends to the person's phones signed in to that kitchen only, with the link to open, and forgets a phone Expo says is gone", async () => {
    const [org, other] = [await kitchen(), await kitchen()];
    const a = await person(org.id);
    const elsewhere = await person(other.id, a.userId);
    const [live, gone, otherKitchen] = [expoToken(), expoToken(), expoToken()];
    await prisma.mobilePushToken.createMany({
      data: [
        { token: live, platform: "android", userId: a.userId, organizationId: org.id, sessionId: a.sessionId },
        { token: gone, platform: "ios", userId: a.userId, organizationId: org.id, sessionId: a.sessionId },
        { token: otherKitchen, platform: "android", userId: a.userId, organizationId: other.id, sessionId: elsewhere.sessionId },
      ],
    });
    // Expo answers one ticket per message, in the order sent: the "gone" phone's ticket says DeviceNotRegistered.
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      const messages = JSON.parse(String(init?.body)) as { to: string }[];
      const tickets = messages.map((m) => (m.to === gone ? { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } } : { status: "ok", id: "t1" }));
      return new Response(JSON.stringify({ data: tickets }), { status: 200 });
    });
    const result = await sendAppPush(a.userId, org.id, { title: "New order", body: "Asha placed an order", url: "/orders/o1" }, fetchMock as unknown as typeof fetch);

    expect(result).toEqual({ status: "sent", devices: 1 });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://exp.host/--/api/v2/push/send");
    const sent = JSON.parse(String(init?.body)) as { to: string; title: string; body: string; data: { url: string } }[];
    expect(sent.map((m) => m.to).sort()).toEqual([live, gone].sort());
    expect(sent[0]).toMatchObject({ title: "New order", body: "Asha placed an order", data: { url: "/orders/o1" } });
    const left = await prisma.mobilePushToken.findMany({ where: { userId: a.userId }, select: { token: true } });
    expect(left.map((t) => t.token).sort()).toEqual([live, otherKitchen].sort());
  });

  it("sends nothing when the person has no phone, or switched push off; a failing Expo call is reported, never thrown", async () => {
    const org = await kitchen();
    const a = await person(org.id);
    const fetchMock = ok([]);
    expect(await sendAppPush(a.userId, org.id, { title: "t", body: "b" }, fetchMock as unknown as typeof fetch)).toEqual({ status: "skipped", reason: "No phone has the app signed in." });
    expect(fetchMock).not.toHaveBeenCalled();

    await prisma.mobilePushToken.create({ data: { token: expoToken(), platform: "android", userId: a.userId, organizationId: org.id, sessionId: a.sessionId } });
    await prisma.user.update({ where: { id: a.userId }, data: { pushEnabled: false } });
    expect((await sendAppPush(a.userId, org.id, { title: "t", body: "b" }, fetchMock as unknown as typeof fetch)).status).toBe("skipped");
    expect(fetchMock).not.toHaveBeenCalled();

    await prisma.user.update({ where: { id: a.userId }, data: { pushEnabled: true } });
    const broken = vi.fn(async () => {
      throw new Error("network down");
    });
    expect(await sendAppPush(a.userId, org.id, { title: "t", body: "b" }, broken as unknown as typeof fetch)).toEqual({ status: "failed", reason: "network down" });
  });
});
