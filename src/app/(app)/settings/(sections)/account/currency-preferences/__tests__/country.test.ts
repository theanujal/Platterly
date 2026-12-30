import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";

let organizationId = "";
let userId = "";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId, session: { user: { id: userId } } }), requirePermission: async () => {} }));

import CurrencyPreferencesPage from "../page";
import { updateCountryAction } from "../actions";

// W7 Task 2: the Country row on Settings → Currency & Time Zone (decision 3).
const orgIds: string[] = [];
const userIds: string[] = [];
async function kitchen(countryCode: string, role = "owner") {
  organizationId = crypto.randomUUID();
  userId = crypto.randomUUID();
  orgIds.push(organizationId);
  userIds.push(userId);
  await prisma.organization.create({ data: { id: organizationId, name: `Country ${countryCode}`, slug: `country-${organizationId.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode } });
  await prisma.user.create({ data: { id: userId, name: "Owner", email: `p-${userId}@example.test`, emailVerified: true } });
  await prisma.member.create({ data: { id: crypto.randomUUID(), organizationId, userId, role, createdAt: new Date() } });
}
const save = (country: string) => {
  const data = new FormData();
  data.set("country", country);
  return updateCountryAction(data);
};
const html = async () => renderToStaticMarkup(await CurrencyPreferencesPage());
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.inventory.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

describe("updateCountryAction", () => {
  it("lets the owner move an open kitchen to the UK", async () => {
    await kitchen("IN");
    expect(await save("GB")).toEqual({ ok: true });
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).countryCode).toBe("GB");
  });
  it("refuses a code that is not one of the five, a manager and a locked kitchen", async () => {
    await kitchen("IN");
    expect((await save("FR")).ok).toBe(false);
    await kitchen("IN", "manager");
    expect((await save("GB")).ok).toBe(false);
    await kitchen("US");
    await prisma.inventory.create({ data: { organizationId, name: "Milk", category: "Dairy", unit: "cup" } });
    expect(await save("GB")).toEqual({ ok: false, error: expect.stringMatching(/locked/i) });
    expect((await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).countryCode).toBe("US");
  });
});

describe("the settings page", () => {
  it("shows the country with an edit button for the owner of an open kitchen", async () => {
    await kitchen("US");
    const page = await html();
    expect(page).toContain("United States");
    expect(page).toContain("Edit Country");
  });
  it("shows why a locked kitchen cannot change it, and no edit button", async () => {
    await kitchen("CA");
    await prisma.inventory.create({ data: { organizationId, name: "Milk", category: "Dairy", unit: "cup" } });
    const page = await html();
    expect(page).toContain("Canada");
    expect(page).toContain("Locked because a stock item or recipe uses cups, pints or other units whose size depends on the country.");
    expect(page).not.toContain("Edit Country");
  });
  it("shows no edit button to a manager", async () => {
    await kitchen("IN", "manager");
    const page = await html();
    expect(page).toContain("India");
    expect(page).not.toContain("Edit Country");
  });
});
