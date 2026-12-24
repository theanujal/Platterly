import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getKitchenUnits } from "../kitchen-units";
import { UnitsProvider, useUnits } from "../use-units";

// W5 Task 3: the kitchen's units on the server (getKitchenUnits) and in client components (useUnits under the app layout's UnitsProvider).
const orgIds: string[] = [];
afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
});

describe("getKitchenUnits", () => {
  it("reads the kitchen's country and measurement system", async () => {
    const id = crypto.randomUUID();
    orgIds.push(id);
    await prisma.organization.create({ data: { id, name: "Units US", slug: `units-${id.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode: "US", currency: "USD", measurementSystem: "US_CUSTOMARY" } });
    expect(await getKitchenUnits(id)).toEqual({ countryCode: "US", measurementSystem: "US_CUSTOMARY" });
  });
  it("is India for a missing kitchen, never throws", async () => {
    expect(await getKitchenUnits("no-such-kitchen")).toEqual({ countryCode: "IN", measurementSystem: "METRIC" });
  });
});

function Probe() {
  const k = useUnits();
  return h("p", null, `${k.countryCode}|${k.measurementSystem}`);
}

describe("useUnits", () => {
  it("is India outside a provider", () => {
    expect(renderToStaticMarkup(h(Probe))).toBe("<p>IN|METRIC</p>");
  });
  it("follows the kitchen inside UnitsProvider", () => {
    expect(renderToStaticMarkup(h(UnitsProvider, { value: { countryCode: "US", measurementSystem: "US_CUSTOMARY" }, children: h(Probe) }))).toBe("<p>US|US_CUSTOMARY</p>");
  });
});
