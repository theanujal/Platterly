import { afterEach, describe, expect, it, vi } from "vitest";

// The real header search against the real DB, signed in as a throwaway person; sign-in itself is stubbed.
const who = vi.hoisted(() => ({ userId: "", organizationId: "", canViewOrders: true }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: who.userId } }, organizationId: who.organizationId }),
  hasPermission: async () => who.canViewOrders,
  canSee: async () => true,
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));

import { prisma } from "@/lib/db";
import { searchOrdersAction } from "@/app/(app)/actions";
import { addLocation, setMultiLocationEnabled } from "@/modules/locations/locations";
import { setMemberLocation } from "@/modules/team/team";

const orgIds: string[] = [];
const userIds: string[] = [];
const planIds: string[] = [];

afterEach(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  orgIds.length = userIds.length = planIds.length = 0;
});

/** A multi-location kitchen with one order at North and one at South, and a staff member. */
async function seed() {
  const plan = await prisma.subscriptionPlan.create({ data: { code: `so-${crypto.randomUUID()}`, name: "SO", multiLocation: true } });
  planIds.push(plan.id);
  const org = await prisma.organization.create({ data: { id: crypto.randomUUID(), name: "Search Co", slug: `so-${crypto.randomUUID().slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  orgIds.push(org.id);
  await prisma.subscription.create({ data: { organizationId: org.id, subscriptionPlanId: plan.id, status: "ACTIVE", startDate: new Date() } });
  const person = async (role: string) => {
    const user = await prisma.user.create({ data: { id: crypto.randomUUID(), name: role, email: `${role}-${crypto.randomUUID()}@example.test`, emailVerified: true } });
    userIds.push(user.id);
    const member = await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId: org.id, userId: user.id, role, createdAt: new Date() } });
    return { user, member };
  };
  const owner = await person("owner");
  const staff = await person("staff");
  await setMultiLocationEnabled(org.id, true, owner.user.id);
  const north = await addLocation(org.id, "North", owner.user.id);
  const south = await addLocation(org.id, "South", owner.user.id);
  const eventType = await prisma.eventType.create({ data: { organizationId: org.id, name: "Wedding" } });
  const order = async (orderNumber: string, kitchenId: string) => {
    const customer = await prisma.customer.create({ data: { organizationId: org.id, name: `Customer ${orderNumber}`, phone: `+9198${Math.floor(10000000 + Math.random() * 89999999)}` } });
    const when = new Date(Date.now() + 10 * 86_400_000);
    const created = await prisma.order.create({ data: { organizationId: org.id, orderNumber, customerId: customer.id, eventTypeId: eventType.id, eventStartDate: when, eventEndDate: when, total: 1000, subtotal: 1000, balance: 1000, status: "APPROVED" } });
    await prisma.event.create({ data: { organizationId: org.id, customerId: customer.id, eventTypeId: eventType.id, name: "E", startDate: when, endDate: when, orderId: created.id, assignedKitchenId: kitchenId } });
  };
  await order("SRCH-N-153", north.id);
  await order("SRCH-S-153", south.id);
  who.organizationId = org.id;
  return { org, owner, staff, north };
}

describe("header order search (#153)", () => {
  it("a member held to one location finds only that location's orders; the owner on all locations finds both", async () => {
    const { org, owner, staff, north } = await seed();
    await setMemberLocation(org.id, staff.member.id, north.id, owner.user.id);

    who.userId = staff.user.id;
    expect((await searchOrdersAction("SRCH")).map((o) => o.orderNumber)).toEqual(["SRCH-N-153"]);

    who.userId = owner.user.id;
    expect((await searchOrdersAction("SRCH")).map((o) => o.orderNumber).sort()).toEqual(["SRCH-N-153", "SRCH-S-153"]);
  });

  it("a role that cannot open Orders gets nothing back, not a refusal (#176)", async () => {
    const { owner } = await seed();
    who.userId = owner.user.id;
    who.canViewOrders = false;
    try {
      expect(await searchOrdersAction("SRCH")).toEqual([]);
    } finally {
      who.canViewOrders = true;
    }
  });
});
