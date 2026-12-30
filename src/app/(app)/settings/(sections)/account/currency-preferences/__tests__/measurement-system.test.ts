import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";

let organizationId = "";
const requirePermission = vi.fn<(...args: unknown[]) => Promise<void>>();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId, session: { user: { id: "" } } }), requirePermission: (...args: unknown[]) => requirePermission(...args) }));

import CurrencyPreferencesPage from "../page";
import { updateMeasurementSystemAction } from "../actions";

// W5 Task 3: the measurement setting (decision 7), shown and saved only outside India.
const orgIds: string[] = [];
async function kitchen(countryCode: string) {
  const id = crypto.randomUUID();
  orgIds.push(id);
  await prisma.organization.create({ data: { id, name: `Measure ${countryCode}`, slug: `measure-${id.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode } });
  organizationId = id;
}
const stored = async () => (await prisma.organization.findUniqueOrThrow({ where: { id: organizationId } })).measurementSystem;
const save = (value: string) => {
  const data = new FormData();
  data.set("measurementSystem", value);
  return updateMeasurementSystemAction(data);
};
beforeEach(() => {
  requirePermission.mockReset().mockResolvedValue(undefined); // in braces: Vitest runs a returned function as cleanup
});
afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
});

describe("updateMeasurementSystemAction", () => {
  it("saves US customary for a kitchen in Canada, and metric again", async () => {
    await kitchen("CA");
    expect(await save("US_CUSTOMARY")).toEqual({ ok: true });
    expect(await stored()).toBe("US_CUSTOMARY");
    expect(requirePermission).toHaveBeenCalledWith({ settings: ["edit"] }, organizationId);
    expect(await save("METRIC")).toEqual({ ok: true });
    expect(await stored()).toBe("METRIC");
  });
  it("saves nothing without the edit permission", async () => {
    await kitchen("CA");
    requirePermission.mockRejectedValue(new Error("forbidden"));
    await expect(save("US_CUSTOMARY")).rejects.toThrow("forbidden");
    expect(await stored()).toBe("METRIC");
  });
  it("refuses any other value", async () => {
    await kitchen("CA");
    for (const bad of ["", "IMPERIAL", "metric"]) expect((await save(bad)).ok, bad).toBe(false);
    expect(await stored()).toBe("METRIC");
  });
  it("refuses a kitchen in India", async () => {
    await kitchen("IN");
    expect((await save("US_CUSTOMARY")).ok).toBe(false);
    expect(await stored()).toBe("METRIC");
  });
});

describe("the settings page", () => {
  const html = async () => renderToStaticMarkup(await CurrencyPreferencesPage());
  it("has no measurement setting in India", async () => {
    await kitchen("IN");
    expect(await html()).not.toContain("Measurement");
  });
  it("shows it in Canada", async () => {
    await kitchen("CA");
    const page = await html();
    expect(page).toContain("Measurement System");
    expect(page).toContain("Metric (kg, litres)");
    expect(page).toContain("Changes which units are listed first. Items you already have keep their unit.");
  });
});
