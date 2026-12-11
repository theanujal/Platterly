import { describe, it, expect, afterEach, vi } from "vitest";

// #154: a business that Ops or the Platform suspended or closed is held at /business-suspended by the one gate every page,
// Server Action and app call goes through. The signed-in session is stubbed; the organization and membership rows are real.
const signedIn = vi.hoisted(() => ({ userId: "", activeOrganizationId: "" as string | null }));
vi.mock("@/lib/auth/auth", () => ({
  auth: { api: { getSession: async () => ({ user: { id: signedIn.userId }, session: { activeOrganizationId: signedIn.activeOrganizationId } }) } },
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  forbidden: () => {
    throw new Error("forbidden");
  },
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/modules/ops-link/entitlements", () => ({ isLocked: async () => false }));

import { prisma } from "@/lib/db";
import { requireActiveOrganization } from "../require-session";

const orgIds: string[] = [];
const userIds: string[] = [];

afterEach(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  orgIds.length = userIds.length = 0;
});

async function ownerOf(status: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") {
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Suspended Co", slug: `sus-${crypto.randomUUID().slice(0, 8)}`, status, createdAt: new Date() } });
  orgIds.push(org.id);
  const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `owner-${crypto.randomUUID()}@example.test`, emailVerified: true } });
  userIds.push(user.id);
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role: "owner", createdAt: new Date() } });
  signedIn.userId = user.id;
  signedIn.activeOrganizationId = org.id;
  return org;
}

describe("a suspended or closed business (#154)", () => {
  it.each(["SUSPENDED", "DEACTIVATED"] as const)("%s is sent to /business-suspended, even where a locked plan is allowed", async (status) => {
    await ownerOf(status);
    await expect(requireActiveOrganization()).rejects.toThrow("redirect /business-suspended");
    await expect(requireActiveOrganization({ allowLocked: true })).rejects.toThrow("redirect /business-suspended");
  });

  it("reaches the notice and the renew screens, which pass allowSuspended", async () => {
    const org = await ownerOf("SUSPENDED");
    await expect(requireActiveOrganization({ allowLocked: true, allowSuspended: true })).resolves.toMatchObject({ organizationId: org.id });
  });

  it("an active business goes through as before", async () => {
    const org = await ownerOf("ACTIVE");
    await expect(requireActiveOrganization()).resolves.toMatchObject({ organizationId: org.id });
  });
});
