import { afterAll, beforeAll, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { suggestAllergens } from "../suggest-allergens";

// W6b Task 4. Made-up words, so the real library never matches.
const tag = `zq${crypto.randomUUID().replace(/[^a-z]/g, "").slice(0, 8)}`;
const [us, india] = [crypto.randomUUID(), crypto.randomUUID()];
const milk = { contains: ["MILK"], mayContain: [] };
const add = (name: string, extra: Record<string, unknown> = {}) => prisma.systemIngredient.create({ data: { name: `${tag} ${name}`, categoryName: "Dairy", unit: "kg", allergens: milk, ...extra } });

beforeAll(async () => {
  for (const [id, countryCode] of [[us, "US"], [india, "IN"]]) await prisma.organization.create({ data: { id, name: "Suggest", slug: `sug-${id.slice(0, 8)}`, createdAt: new Date(), countryCode } });
  await add("Butter (White)", { aliases: [`${tag} makkhan`] });
  await add("Hidden", { isActive: false });
  await add("Masala", { allergens: undefined });
});
afterAll(async () => {
  await prisma.systemIngredient.deleteMany({ where: { name: { startsWith: tag } } });
  await prisma.organization.deleteMany({ where: { id: { in: [us, india] } } });
});

it("suggests for the same name or another name of it, never for a close one, a hidden one or one without a suggestion", async () => {
  const names = ["Butter (White)", "butter", "makkhan", "Butter (Peanut)", "Peanut Butter", "Buttor", "Hidden", "Masala"].map((n) => `${tag} ${n}`);
  const found = await suggestAllergens(us, names);
  expect([...found.keys()].map((n) => n.slice(tag.length + 1))).toEqual(["Butter (White)", "butter", "makkhan"]);
  expect(found.get(names[0])).toEqual(milk);
});

it("suggests nothing while the kitchen has allergens off", async () => {
  expect((await suggestAllergens(india, [`${tag} butter`])).size).toBe(0);
});
