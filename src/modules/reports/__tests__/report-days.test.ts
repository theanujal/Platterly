import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { TIME_ZONE_SETTING_KEY } from "@/lib/time/timezone";
import { loadFinanceReport, loadStorefrontReport } from "../more-reports";
import { loadSalesReport } from "../reports";

// #206: a report counts days and months in the kitchen's own time zone, not in India's.
const orgIds: string[] = [];
afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
});

const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const DECEMBER = { from: day("2026-12-01"), to: day("2026-12-31") };
const JANUARY = { from: day("2027-01-01"), to: day("2027-01-31") };
const ALL = { from: null, to: null };

/** A kitchen in `zone` (none set: India) with one order and one storefront visit at `at`. */
async function kitchen(zone: string | null, at: string) {
  const id = crypto.randomUUID();
  orgIds.push(id);
  await prisma.organization.create({ data: { id, name: "Days Co", slug: `days-${id.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  if (zone) await prisma.tenantSetting.create({ data: { organizationId: id, key: TIME_ZONE_SETTING_KEY, value: zone } });
  const customer = await prisma.customer.create({ data: { organizationId: id, name: "Asha", phone: "+919800000206" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: id, name: "Wedding" } });
  await prisma.order.create({ data: { organizationId: id, orderNumber: "D-1", customerId: customer.id, eventTypeId: eventType.id, eventStartDate: day("2027-03-01"), eventEndDate: day("2027-03-01"), total: 1000, subtotal: 1000, balance: 1000, status: "APPROVED", createdAt: new Date(at) } });
  await prisma.storefrontVisit.create({ data: { organizationId: id, source: "DIRECT", device: "MOBILE", visitorKey: "v1", visitedAt: new Date(at) } });
  return { organizationId: id };
}

describe("report days and months (#206)", () => {
  it.each([
    ["Austin, 1 pm on 31 December", "America/Chicago", "2026-12-31T19:00:00Z", "2026-12", "2026-12-31"],
    ["Austin, 1 am on 1 January", "America/Chicago", "2027-01-01T07:00:00Z", "2027-01", "2027-01-01"],
    ["Sydney, half past midnight on 1 January", "Australia/Sydney", "2026-12-31T13:30:00Z", "2027-01", "2027-01-01"],
    ["Sydney, half past eleven at night on 31 December", "Australia/Sydney", "2026-12-31T12:30:00Z", "2026-12", "2026-12-31"],
    ["India, half past midnight on 1 January", null, "2026-12-31T19:00:00Z", "2027-01", "2027-01-01"],
    ["India, half past eleven at night on 31 December", null, "2026-12-31T18:00:00Z", "2026-12", "2026-12-31"],
  ])("%s", async (_name, zone, at, month, dayKey) => {
    const scope = await kitchen(zone, at);
    const [inside, outside] = month === "2026-12" ? [DECEMBER, JANUARY] : [JANUARY, DECEMBER];
    expect((await loadSalesReport(scope, inside)).revenue).toBe(1000);
    expect((await loadSalesReport(scope, outside)).revenue).toBe(0);
    expect((await loadSalesReport(scope, ALL)).revenueByMonth.map((m) => m.month)).toEqual([month]);
    expect((await loadFinanceReport(scope, ALL)).finance.months.map((m) => m.month)).toEqual([month]);
    expect((await loadStorefrontReport(scope, inside)).storefront.series.map((s) => s.key)).toEqual([dayKey]);
    expect((await loadStorefrontReport(scope, ALL)).storefront.series.map((s) => s.key)).toEqual([month]);
  });
});
