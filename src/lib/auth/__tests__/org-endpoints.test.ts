import { describe, it, expect, afterEach } from "vitest";

// F2 (security review 2026-11-23): Better Auth's /organization/* endpoints skip the app's own tenant rules, so a browser must not reach them.
// The app's server code still calls them through auth.api.*, and that must keep working.
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db";
import { disableMember } from "@/modules/team/team";

const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

const person = async (label: string) => {
  const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: label, email: `${label}-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  return user;
};

const browser = (path: string, init?: RequestInit) => auth.handler(new Request(`http://catering.localhost:3000/api/auth${path}`, init));

describe("Better Auth organization endpoints (F2)", () => {
  it("answer 404 to a browser request", async () => {
    const create = await browser("/organization/create", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Sneaky", slug: `sneaky-${crypto.randomUUID().slice(0, 8)}` }) });
    expect(create.status).toBe(404);
    expect((await browser("/organization/get-full-organization")).status).toBe(404);
    expect((await browser("/organization/list")).status).toBe(404);
  });

  it("still work for the app's own server calls through auth.api", async () => {
    const owner = await person("owner");
    const org = await auth.api.createOrganization({ body: { name: "Server Made", slug: `srv-${crypto.randomUUID().slice(0, 8)}`, userId: owner.id } });
    if (org) orgIds.push(org.id);
    expect(org?.id).toBeTruthy();
  });

  it("other auth endpoints are untouched", async () => {
    expect((await browser("/get-session")).status).toBe(200);
  });
});

describe("disabling a teammate (F2)", () => {
  it("signs them out of this kitchen's sessions; a session in another kitchen stays", async () => {
    const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Disabled Member Co", slug: `dm-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
    orgIds.push(org.id);
    const owner = await person("owner");
    const staff = await person("manager");
    await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: owner.id, role: "owner", createdAt: new Date() } });
    const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: staff.id, role: "manager", createdAt: new Date() } });
    const session = (activeOrganizationId: string) =>
      prisma.session.create({ data: { id: crypto.randomUUID(), token: crypto.randomUUID(), userId: staff.id, activeOrganizationId, expiresAt: new Date(Date.now() + 86_400_000) } });
    const here = await session(org.id);
    const elsewhere = await session(crypto.randomUUID());

    await disableMember(org.id, member.id, owner.id);

    expect(await prisma.session.findUnique({ where: { id: here.id } })).toBeNull();
    expect(await prisma.session.findUnique({ where: { id: elsewhere.id } })).not.toBeNull();
  });
});
