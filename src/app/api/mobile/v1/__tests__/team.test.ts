import { describe, it, expect, afterEach, vi } from "vitest";

vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");

// Team, view only (mobile plan, Phase 3 step 3). Real auth (bearer sessions), roles, members, the Privacy tab setting and locations.
// Stood in for: Next's request scope (headers() answers with the request under test).
const current = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => current.headers, cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => {}, delete: () => {} }) }));

import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/auth";
import { setSetting } from "@/lib/settings/settings";
import { MULTI_LOCATION_KEY } from "@/modules/locations/locations";
import { TEAM_PRIVACY_KEY } from "@/app/(app)/settings/(sections)/team/types";
import { GET as teamRoute } from "../team/route";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];
afterEach(async () => {
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.subscription.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/** An owner, a manager, a disabled kitchen member held to North, and a staff member; locations on. */
async function kitchen() {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Mobile Team", slug: `mobt-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  const plan = await prisma.subscriptionPlan.create({ data: { code: `mobt-test-${crypto.randomUUID()}`, name: "Mobile Team Multi", multiLocation: true } });
  planIds.push(plan.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  await setSetting(org.id, MULTI_LOCATION_KEY, true);
  const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "Main branch", isDefault: true } });
  const north = await prisma.kitchen.create({ data: { organizationId: org.id, branchId: branch.id, name: "North", isDefault: true } });
  const owner = await person(org.id, "owner", "Olive");
  const manager = await person(org.id, "manager", "Mani");
  const cook = await person(org.id, "kitchen", "Kavi", north.id);
  await prisma.member.update({ where: { id: cook.member.id }, data: { disabledAt: new Date() } });
  const staff = await person(org.id, "staff", "Sam");
  return { org, owner, manager, cook, staff };
}

async function person(organizationId: string, role: string, name: string, locationId?: string) {
  const user = await prisma.user.create({ data: { id: `mobt-test-${crypto.randomUUID()}`, name, email: `mobt-${crypto.randomUUID()}@example.test`, emailVerified: true, image: "https://example.test/a.png" } });
  userIds.push(user.id);
  const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId: user.id, role, locationId, createdAt: new Date() } });
  const token = (await (await auth.$context).internalAdapter.createSession(user.id, false, { activeOrganizationId: organizationId, userAgent: "caterly-mobile" })).token;
  return { token, member, email: user.email };
}

const call = (token: string) => {
  current.headers = new Headers({ authorization: `Bearer ${token}` });
  return teamRoute(new Request("http://catering.localhost/api/mobile/v1/team", { headers: current.headers }), { params: Promise.resolve({}) } as never);
};

describe("GET /api/mobile/v1/team", () => {
  it("lists every member with only the named fields; the location only for non-owners; disabled and you flagged", async () => {
    const k = await kitchen();
    const res = await call(k.owner.token);
    expect(res.status).toBe(200);
    const { members } = await res.json();
    expect(members.map((m: { name: string }) => m.name)).toEqual(["Olive", "Mani", "Kavi", "Sam"]);
    expect(members[0]).toEqual({ id: k.owner.member.id, name: "Olive", email: k.owner.email, role: "owner", disabled: false, you: true, joinedAt: expect.any(String) });
    expect(members[2]).toMatchObject({ role: "kitchen", location: "North", disabled: true, you: false });
    expect(members[3]).toMatchObject({ location: null });
  });

  it("follows the Privacy tab for a manager: hidden emails left out, own row and the owner in full; visibility off shows only self and owner", async () => {
    const k = await kitchen();
    await setSetting(k.org.id, TEAM_PRIVACY_KEY, { allowTeamVisibility: true, showName: false, showEmail: false, showAvatar: false });
    const rows = (await (await call(k.manager.token)).json()).members;
    expect(rows.find((m: { role: string }) => m.role === "owner")).toMatchObject({ name: "Olive", email: k.owner.email });
    expect(rows.find((m: { you: boolean }) => m.you)).toMatchObject({ name: "Mani", email: k.manager.email });
    expect(rows.find((m: { role: string }) => m.role === "staff")).toEqual(expect.not.objectContaining({ email: expect.anything() }));
    expect(rows.find((m: { role: string }) => m.role === "staff").name).toBe("Team member");

    await setSetting(k.org.id, TEAM_PRIVACY_KEY, { allowTeamVisibility: false, showName: true, showEmail: true, showAvatar: true });
    expect((await (await call(k.manager.token)).json()).members.map((m: { name: string }) => m.name)).toEqual(["Olive", "Mani"]);
  });

  it("refuses roles without users:view", async () => {
    const k = await kitchen();
    expect((await call(k.staff.token)).status).toBe(403);
  });
});
