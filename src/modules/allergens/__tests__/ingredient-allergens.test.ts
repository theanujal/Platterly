import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { createInventoryItem, updateInventoryItem, type InventoryItemInput } from "@/modules/inventory/inventory";
import { allergensOn, setAllergensOn } from "../settings";

// W6b Task 2: what an ingredient contains, and the switch that shows allergens in India.
const orgIds: string[] = [];
let actorId = "";

const makeOrg = async (countryCode: string) => {
  const id = crypto.randomUUID();
  orgIds.push(id);
  await prisma.organization.create({ data: { id, name: `Allergens ${countryCode}`, slug: `alg-${id.slice(0, 8)}`, createdAt: new Date(), countryCode } });
  return id;
};
const input = (more: Partial<InventoryItemInput> = {}): InventoryItemInput => ({ name: "Paneer", category: "Dairy", unit: "kg", ...more });
const milk = { contains: ["MILK"], mayContain: ["SOY"] } as const;
const set = { contains: [...milk.contains], mayContain: [...milk.mayContain] };

beforeAll(async () => {
  actorId = (await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `alg-${crypto.randomUUID()}@example.test`, emailVerified: true } })).id;
});
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: actorId } });
});

describe("the switch", () => {
  it("is off in India until someone turns it on, and the change is in the audit log", async () => {
    const org = await makeOrg("IN");
    expect(await allergensOn(org)).toBe(false);
    await setAllergensOn(org, true, actorId);
    expect(await allergensOn(org)).toBe(true);
    await setAllergensOn(org, false, actorId);
    expect(await allergensOn(org)).toBe(false);
    const log = await prisma.auditLog.findMany({ where: { organizationId: org, action: "allergens.toggle" }, orderBy: { createdAt: "asc" } });
    expect(log.map((l) => [l.before, l.after, l.actorUserId])).toEqual([[{ enabled: false }, { enabled: true }, actorId], [{ enabled: true }, { enabled: false }, actorId]]);
  });

  it("is always on abroad and cannot be turned off", async () => {
    for (const code of ["US", "GB", "CA", "AU"]) {
      const org = await makeOrg(code);
      expect(await allergensOn(org), code).toBe(true);
      await expect(setAllergensOn(org, false, actorId)).rejects.toThrow("always on");
    }
  });
});

describe("an ingredient's allergens", () => {
  it("keeps not checked, checked with nothing, and a list apart", async () => {
    const org = await makeOrg("GB");
    const a = await createInventoryItem(org, input({ name: "A" }), actorId);
    expect([a.allergens, a.allergensCheckedAt]).toEqual([null, null]);
    const b = await createInventoryItem(org, input({ name: "B", allergens: { contains: [], mayContain: [] } }), actorId);
    expect(b.allergens).toEqual({ contains: [], mayContain: [] });
    expect(b.allergensCheckedAt).toBeInstanceOf(Date);
    const c = await createInventoryItem(org, input({ name: "C", allergens: set }), actorId);
    expect(c.allergens).toEqual(set);
  });

  it("dates a real change only, leaves a missing field alone, and can go back to not checked", async () => {
    const org = await makeOrg("US");
    const item = await createInventoryItem(org, input({ allergens: set }), actorId);
    const old = new Date("2026-01-01T00:00:00Z");
    await prisma.inventory.update({ where: { id: item.id }, data: { allergensCheckedAt: old } });
    expect((await updateInventoryItem(org, item.id, input({ allergens: set, description: "Fresh" }), actorId)).allergensCheckedAt).toEqual(old);
    expect((await updateInventoryItem(org, item.id, input(), actorId)).allergens).toEqual(set);
    const changed = await updateInventoryItem(org, item.id, input({ allergens: { contains: ["MILK", "WHEAT"], mayContain: [] } }), actorId);
    expect(changed.allergensCheckedAt!.getTime()).toBeGreaterThan(old.getTime());
    const cleared = await updateInventoryItem(org, item.id, input({ allergens: null }), actorId);
    expect([cleared.allergens, cleared.allergensCheckedAt]).toEqual([null, null]);
    const log = await prisma.auditLog.findMany({ where: { organizationId: org, recordId: item.id, action: "inventory.update" }, orderBy: { createdAt: "asc" } });
    expect(log.slice(-2).map((l) => [(l.before as { allergens: unknown }).allergens, (l.after as { allergens: unknown }).allergens])).toEqual([[set, { contains: ["MILK", "WHEAT"], mayContain: [] }], [{ contains: ["MILK", "WHEAT"], mayContain: [] }, null]]);
  });

  it("India with the switch off ignores what is sent and keeps what was saved", async () => {
    const org = await makeOrg("IN");
    const item = await createInventoryItem(org, input({ allergens: set }), actorId);
    expect(item.allergens).toBeNull();
    await setAllergensOn(org, true, actorId);
    await updateInventoryItem(org, item.id, input({ allergens: set }), actorId);
    await setAllergensOn(org, false, actorId);
    expect((await updateInventoryItem(org, item.id, input({ allergens: null }), actorId)).allergens).toEqual(set);
  });

  it("refuses another kitchen's item", async () => {
    const [mine, theirs] = [await makeOrg("GB"), await makeOrg("GB")];
    const item = await createInventoryItem(theirs, input({ allergens: set }), actorId);
    await expect(updateInventoryItem(mine, item.id, input({ allergens: null }), actorId)).rejects.toThrow();
    expect((await prisma.inventory.findUniqueOrThrow({ where: { id: item.id } })).allergens).toEqual(set);
  });
});
