import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Allergen, AllergenSet } from "@platterly/contract/allergens";
import { prisma } from "@/lib/db";
import { createInventoryItem, updateInventoryItem } from "@/modules/inventory/inventory";
import { createMenuItem, duplicateMenuItem, updateMenuItem, type MenuItemInput } from "@/modules/menus/item";
import { createAddOn, duplicateAddOn, updateAddOn, type AddOnInput } from "@/modules/addons/addon";
import { saveRecipe } from "@/modules/recipes/recipe";
import { addOnAllergens, dishAllergens } from "../dish-allergens";
import { parseDishAllergens, type DishAllergensInput } from "../dish-state";
import { setAllergensOn } from "../settings";

// W6b Task 3: a dish's list, its labels and the kitchen's confirmation.
const orgIds: string[] = [];
let actorId = "";
const makeOrg = async (countryCode = "GB") => {
  const id = crypto.randomUUID();
  orgIds.push(id);
  await prisma.organization.create({ data: { id, name: `Dish ${countryCode}`, slug: `dal-${id.slice(0, 8)}`, createdAt: new Date(), countryCode } });
  return id;
};
const list = (contains: Allergen[] = [], mayContain: Allergen[] = []): AllergenSet => ({ contains, mayContain });
const said = (more: Partial<DishAllergensInput> = {}): DishAllergensInput => ({ manual: list(), labels: [], confirm: null, ...more });
const dish = (allergens?: DishAllergensInput, more: Partial<MenuItemInput> = {}): MenuItemInput => ({ name: "Korma", foodType: "VEGETARIAN", price: 5, allergens, ...more });
const addOn = (allergens?: DishAllergensInput, more: Partial<AddOnInput> = {}): AddOnInput => ({ name: "Kulfi counter", type: "LIVE_COUNTER", priceType: "PER_PLATE", price: 2, allergens, ...more });
const stock = (org: string, name: string, allergens: AllergenSet | null) => createInventoryItem(org, { name, category: "Other", unit: "kg", allergens }, actorId);
const recipe = (org: string, dishId: string, ...ids: string[]) => saveRecipe(org, dishId, { yieldServings: 10, ingredients: ids.map((inventoryId) => ({ inventoryId, quantity: 1 })) }, actorId);
const state = async (org: string, id: string) => (await dishAllergens(org, [id])).get(id)!;

beforeAll(async () => {
  actorId = (await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `dal-${crypto.randomUUID()}@example.test`, emailVerified: true } })).id;
});
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.recipe.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: actorId } });
});

/** A confirmed dish with Paneer (milk) in its Draft recipe. */
async function confirmedKorma(org: string) {
  const paneer = await stock(org, "Paneer", list(["MILK"]));
  const item = await createMenuItem(org, dish(), actorId);
  await recipe(org, item.id, paneer.id);
  await updateMenuItem(org, item.id, dish(said({ confirm: list(["MILK"]) })), actorId);
  return { item, paneer };
}

describe("a dish's list", () => {
  it("adds the recipe, Draft too, to what was added by hand, and starts as not confirmed", async () => {
    const org = await makeOrg();
    const paneer = await stock(org, "Paneer", list(["MILK"], ["SOY"]));
    const item = await createMenuItem(org, dish(said({ manual: list(["SOY"], ["MILK"]) })), actorId);
    await recipe(org, item.id, paneer.id);
    expect(await state(org, item.id)).toMatchObject({ current: list(["MILK", "SOY"]), confirmed: false, unchecked: [], ingredients: [{ name: "Paneer", allergens: list(["MILK"], ["SOY"]) }] });
  });

  it("stops being confirmed at once when the recipe gains cashew, and is confirmed again without it", async () => {
    const org = await makeOrg();
    const { item, paneer } = await confirmedKorma(org);
    expect((await state(org, item.id)).confirmed).toBe(true);
    const cashew = await stock(org, "Cashew", list(["CASHEW"]));
    await recipe(org, item.id, paneer.id, cashew.id);
    expect(await state(org, item.id)).toMatchObject({ current: list(["MILK", "CASHEW"]), confirmed: false });
    await recipe(org, item.id, paneer.id);
    expect((await state(org, item.id)).confirmed).toBe(true);
  });

  it("stops being confirmed when an ingredient's own list changes or goes back to not checked", async () => {
    const org = await makeOrg();
    const { item, paneer } = await confirmedKorma(org);
    const save = (allergens: AllergenSet | null) => updateInventoryItem(org, paneer.id, { name: "Paneer", category: "Other", unit: "kg", allergens }, actorId);
    await save(list(["MILK"], ["SOY"]));
    expect((await state(org, item.id)).confirmed).toBe(false);
    await save(list(["MILK"]));
    expect((await state(org, item.id)).confirmed).toBe(true);
    await save(null);
    expect(await state(org, item.id)).toMatchObject({ confirmed: false, unchecked: ["Paneer"] });
  });

  it("follows an ingredient swapped for another", async () => {
    const org = await makeOrg();
    const { item } = await confirmedKorma(org);
    await recipe(org, item.id, (await stock(org, "Tofu", list(["SOY"]))).id);
    expect(await state(org, item.id)).toMatchObject({ current: list(["SOY"]), confirmed: false });
  });

  it("never calls an unreadable list confirmed", async () => {
    const org = await makeOrg();
    const item = await createMenuItem(org, dish(said({ confirm: list() })), actorId);
    expect((await state(org, item.id)).confirmed).toBe(true);
    await prisma.menuItem.update({ where: { id: item.id }, data: { allergens: { contains: ["KIWI"], mayContain: [] } } });
    expect((await state(org, item.id)).confirmed).toBe(false);
  });
});

describe("confirming", () => {
  it("names the unchecked ingredient and saves nothing", async () => {
    const org = await makeOrg();
    const item = await createMenuItem(org, dish(), actorId);
    await recipe(org, item.id, (await stock(org, "Garam masala", null)).id);
    await expect(updateMenuItem(org, item.id, dish(said({ confirm: list() }), { name: "New name" }), actorId)).rejects.toThrow("Garam masala");
    expect(await prisma.menuItem.findUniqueOrThrow({ where: { id: item.id } })).toMatchObject({ name: "Korma", allergensConfirmed: null });
  });

  it("refuses a list that is not the one there is now", async () => {
    const org = await makeOrg();
    const { item, paneer } = await confirmedKorma(org);
    await recipe(org, item.id, paneer.id, (await stock(org, "Cashew", list(["CASHEW"]))).id);
    await expect(updateMenuItem(org, item.id, dish(said({ confirm: list(["MILK"]) })), actorId)).rejects.toThrow("changed");
  });

  it("keeps the date when nothing changed, clears it on untick, and logs who confirmed what", async () => {
    const org = await makeOrg();
    const { item } = await confirmedKorma(org);
    const old = new Date("2026-01-01T00:00:00Z");
    await prisma.menuItem.update({ where: { id: item.id }, data: { allergensConfirmedAt: old } });
    const again = await updateMenuItem(org, item.id, dish(said({ confirm: list(["MILK"]) }), { price: 6 }), actorId);
    expect([again.allergensConfirmedAt, again.allergensConfirmedByUserId]).toEqual([old, actorId]);
    expect((await updateMenuItem(org, item.id, dish(), actorId)).allergensConfirmed).toEqual(list(["MILK"]));
    const off = await updateMenuItem(org, item.id, dish(said()), actorId);
    expect([off.allergensConfirmed, off.allergensConfirmedAt, off.allergensConfirmedByUserId]).toEqual([null, null, null]);
    const log = await prisma.auditLog.findMany({ where: { organizationId: org, action: "allergens.confirm" } });
    expect(log.map((l) => [l.recordType, l.recordId, l.actorUserId, l.after])).toEqual([["MenuItem", item.id, actorId, { name: "Korma", allergens: list(["MILK"]), labels: [] }]]);
  });
});

describe("dietary labels", () => {
  it("refuses one the list contradicts, also through 'may contain', a Non-Veg dish or onion and garlic", async () => {
    const org = await makeOrg();
    await expect(createMenuItem(org, dish(said({ manual: list([], ["OATS"]), labels: ["GLUTEN_FREE"] })), actorId)).rejects.toThrow("Gluten-free");
    await expect(createMenuItem(org, dish(said({ labels: ["VEGAN"] }), { foodType: "NON_VEGETARIAN" }), actorId)).rejects.toThrow("Vegan");
    await expect(createMenuItem(org, dish(said({ labels: ["JAIN"] }), { onionGarlic: "WITH_ONION_GARLIC" }), actorId)).rejects.toThrow("Jain");
    expect(await prisma.menuItem.count({ where: { organizationId: org } })).toBe(0);
  });

  it("refuses Jain when the kitchen's own Onion / Garlic option contains onion or garlic, and takes it when it does not", async () => {
    const org = await makeOrg();
    await expect(createMenuItem(org, dish(said({ labels: ["JAIN"] }), { onionGarlicCustom: "Onion only", onionGarlic: "WITH_ONION_GARLIC" }), actorId)).rejects.toThrow("Jain");
    const item = await createMenuItem(org, dish(said({ labels: ["JAIN"] }), { onionGarlicCustom: "Hing instead", onionGarlic: "WITHOUT_ONION_GARLIC" }), actorId);
    expect(item).toMatchObject({ onionGarlic: "WITHOUT_ONION_GARLIC", onionGarlicCustom: "Hing instead", dietaryLabels: ["JAIN"] });
  });

  it("hides a saved label once oats come in as 'may contain'", async () => {
    const org = await makeOrg();
    const item = await createMenuItem(org, dish(said({ labels: ["GLUTEN_FREE", "VEGETARIAN"] })), actorId);
    expect((await state(org, item.id)).labels).toEqual(["VEGETARIAN", "GLUTEN_FREE"]);
    await recipe(org, item.id, (await stock(org, "Muesli", list([], ["OATS"]))).id);
    expect((await state(org, item.id)).labels).toEqual(["VEGETARIAN"]);
  });
});

describe("copies, add-ons and other kitchens", () => {
  it("duplicates the list and the labels but not the confirmation, also while India has it off", async () => {
    const org = await makeOrg("IN");
    await setAllergensOn(org, true, actorId);
    const chosen = said({ manual: list(["PEANUT"]), labels: ["VEGAN"], confirm: list(["PEANUT"]) });
    const item = await createMenuItem(org, dish(chosen), actorId);
    const counter = await createAddOn(org, addOn(chosen), actorId);
    await setAllergensOn(org, false, actorId);
    for (const copy of [await duplicateMenuItem(org, item.id, actorId), await duplicateAddOn(org, counter.id, actorId)]) {
      expect(copy).toMatchObject({ allergens: list(["PEANUT"]), dietaryLabels: ["VEGAN"], allergensConfirmed: null, allergensConfirmedAt: null });
    }
  });

  it("India with the switch off ignores what is sent and keeps what was saved", async () => {
    const org = await makeOrg("IN");
    expect((await createMenuItem(org, dish(said({ manual: list(["PEANUT"]) })), actorId)).allergens).toBeNull();
  });

  it("an add-on works the same without a recipe, and a setup style is not food", async () => {
    const org = await makeOrg();
    const counter = await createAddOn(org, addOn(said({ manual: list(["MILK"]) })), actorId);
    const decor = await createAddOn(org, addOn(undefined, { name: "Drapes", type: "SETUP_STYLE" }), actorId);
    const read = async () => addOnAllergens(org, [counter.id, decor.id]);
    expect((await read()).get(counter.id)).toMatchObject({ current: list(["MILK"]), confirmed: false });
    expect((await read()).has(decor.id)).toBe(false);
    await updateAddOn(org, counter.id, addOn(said({ manual: list(["MILK"]), confirm: list(["MILK"]) })), actorId);
    expect((await read()).get(counter.id)!.confirmed).toBe(true);
    expect(await prisma.auditLog.count({ where: { organizationId: org, action: "allergens.confirm", recordType: "AddOn" } })).toBe(1);
  });

  it("another kitchen's dish and add-on are neither shown nor changed", async () => {
    const [mine, theirs] = [await makeOrg(), await makeOrg()];
    const item = await createMenuItem(theirs, dish(), actorId);
    const counter = await createAddOn(theirs, addOn(), actorId);
    expect((await dishAllergens(mine, [item.id])).size + (await addOnAllergens(mine, [counter.id])).size).toBe(0);
    await expect(updateMenuItem(mine, item.id, dish(said({ confirm: list() })), actorId)).rejects.toThrow();
    await expect(updateAddOn(mine, counter.id, addOn(said({ confirm: list() })), actorId)).rejects.toThrow();
  });

  it("refuses a malformed form", () => {
    for (const raw of ["", "null", "{}", '{"manual":{"contains":["KIWI"],"mayContain":[]},"labels":[]}', '{"manual":{"contains":[],"mayContain":[]},"labels":["SAFE"]}', '{"manual":{"contains":[],"mayContain":[]},"labels":[],"confirm":{}}']) {
      expect(() => parseDishAllergens(raw), raw).toThrow("Choose the allergens");
    }
  });
});
