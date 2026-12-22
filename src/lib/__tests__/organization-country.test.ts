import { afterAll, describe, expect, it } from "vitest";
import { countryOf } from "@platterly/contract";
import { prisma } from "@/lib/db";

// Worldwide W2: every kitchen carries a country, currency and measurement system, India by default, whichever path inserts it.
describe("organization country defaults (worldwide W2)", () => {
  const viaPrisma = crypto.randomUUID();
  const viaSql = crypto.randomUUID();

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { id: { in: [viaPrisma, viaSql] } } });
  });

  it("an organization made through Prisma starts as India", async () => {
    await prisma.organization.create({ data: { id: viaPrisma, name: "W2 Prisma", slug: `w2-test-${viaPrisma.slice(0, 8)}`, createdAt: new Date() } });
    const row = await prisma.organization.findUniqueOrThrow({ where: { id: viaPrisma }, select: { countryCode: true, currency: true, measurementSystem: true } });
    expect(row).toEqual({ countryCode: "IN", currency: "INR", measurementSystem: "METRIC" });
  });

  it("a row inserted without the new columns gets the same defaults from the database", async () => {
    await prisma.$executeRaw`INSERT INTO "organization" (id, name, slug, "createdAt") VALUES (${viaSql}, 'W2 SQL', ${`w2-test-${viaSql.slice(0, 8)}`}, now())`;
    const [row] = await prisma.$queryRaw<{ countryCode: string; currency: string; measurementSystem: string }[]>`SELECT "countryCode", currency, "measurementSystem"::text AS "measurementSystem" FROM "organization" WHERE id = ${viaSql}`;
    expect(row).toEqual({ countryCode: "IN", currency: "INR", measurementSystem: "METRIC" });
  });

  it("the values match the W1 country file", async () => {
    const row = await prisma.organization.findUniqueOrThrow({ where: { id: viaPrisma }, select: { countryCode: true, currency: true, measurementSystem: true } });
    const country = countryOf(row.countryCode);
    expect(country.currency).toBe(row.currency);
    expect(country.measurementSystem).toBe(row.measurementSystem);
  });
});
