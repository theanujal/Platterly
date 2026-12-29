import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Allergen, AllergenSet } from "@platterly/contract/allergens";
import { prisma } from "@/lib/db";
import { createAddOn } from "@/modules/addons/addon";
import { createCustomer } from "@/modules/customers/customer";
import { createEventType } from "@/modules/events/event-type";
import { allergensChangedSinceApproval, approveViaLink, getApprovalFreshness, sendMenuForApproval } from "@/modules/menu-approvals/approval-link";
import type { ApprovalSnapshot } from "@/modules/menu-approvals/approval-snapshot";
import { createMenuItem, updateMenuItem, type MenuItemInput } from "@/modules/menus/item";
import { listCustomMenuSections, listStorefrontMenus } from "@/modules/menus/menu";
import { createOrder } from "@/modules/orders/order";
import { createQuotation, getQuotation } from "@/modules/quotations/quotation";
import { buildQuotationSnapshot } from "@/modules/quotations/quotation-snapshot";
import { customerAllergens } from "../dish-allergens";
import type { DishAllergensInput } from "../dish-state";

// W6b Task 6: what a customer may read about a dish. Only a confirmed list, and never silence about one that is not confirmed.
const orgIds: string[] = [];
let actorId = "";
const day = new Date("2027-03-05");
const list = (contains: Allergen[] = [], mayContain: Allergen[] = []): AllergenSet => ({ contains, mayContain });
const confirmed = (manual: AllergenSet, labels: DishAllergensInput["labels"] = []): DishAllergensInput => ({ manual, labels, confirm: manual });
const korma = (allergens: DishAllergensInput, menuIds: string[] = []): MenuItemInput => ({ name: "Korma", foodType: "VEGETARIAN", price: 5, menuIds, allergens });

beforeAll(async () => {
  actorId = (await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `cal-${crypto.randomUUID()}@example.test`, emailVerified: true } })).id;
});
afterAll(async () => {
  const mine = { organizationId: { in: orgIds } };
  await prisma.auditLog.deleteMany({ where: mine });
  await prisma.menuVersionItem.deleteMany({ where: { menuVersion: { menuSelection: mine } } });
  await prisma.menuVersion.deleteMany({ where: { menuSelection: mine } });
  await prisma.menuSelectionItem.deleteMany({ where: { menuSelection: mine } });
  await prisma.menuSelection.deleteMany({ where: mine });
  await prisma.event.deleteMany({ where: mine });
  await prisma.order.deleteMany({ where: mine });
  await prisma.quotation.deleteMany({ where: mine });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: actorId } });
});

/** A kitchen with a confirmed Korma (milk, marked vegetarian), a Salad nobody confirmed, a confirmed counter and a setup style. */
async function kitchen(countryCode = "GB") {
  const org = crypto.randomUUID();
  orgIds.push(org);
  await prisma.organization.create({ data: { id: org, name: "Spice Room", slug: `cal-${org.slice(0, 8)}`, createdAt: new Date(), countryCode } });
  const menu = await prisma.menu.create({ data: { organizationId: org, name: "Feast", menuType: "VEGETARIAN", pricePerPlate: 20 } });
  const dish = await createMenuItem(org, korma(confirmed(list(["MILK"], ["CASHEW"]), ["VEGETARIAN"]), [menu.id]), actorId);
  const salad = await createMenuItem(org, { name: "Salad", foodType: "VEGETARIAN", price: 3, menuIds: [menu.id], allergens: { manual: list(["PEANUT"]), labels: ["VEGAN"], confirm: null } }, actorId);
  const counter = await createAddOn(org, { name: "Kulfi counter", type: "LIVE_COUNTER", priceType: "FIXED", price: 90, allergens: confirmed(list()) }, actorId);
  const decor = await createAddOn(org, { name: "Drapes", type: "SETUP_STYLE", priceType: "FIXED", price: 50 }, actorId);
  return { org, menu, dish, salad, counter, decor };
}

async function orderInput({ org, menu, dish, salad, counter, decor }: Awaited<ReturnType<typeof kitchen>>) {
  const customer = await createCustomer(org, { name: "Asha", phone: "9876543210", email: "asha@example.test" }, actorId);
  const eventType = await createEventType(org, { name: "Wedding" }, actorId);
  const item = (itemType: "MENU_ITEM" | "ADD_ON", catalogId: string) => ({ itemType, catalogId, quantity: 1 });
  return {
    customerId: customer.id, eventTypeId: eventType.id, eventStartDate: day, eventEndDate: day, adultCount: 10, totalParticipants: 10,
    mealPlanEntries: [{ date: day, mealType: "DINNER" as const, menuId: menu.id, items: [item("MENU_ITEM", dish.id), item("MENU_ITEM", salad.id), item("ADD_ON", counter.id), item("ADD_ON", decor.id)] }],
  };
}
const shownBy = (snapshot: ApprovalSnapshot) => Object.fromEntries(snapshot.meals[0].items.map((i) => [i.name, "allergens" in i ? { allergens: i.allergens, labels: i.labels } : "nothing"]));
const frozen = async (org: string) => (await prisma.menuVersion.findFirstOrThrow({ where: { menuSelection: { organizationId: org } }, orderBy: { versionNumber: "desc" } })).snapshot as unknown as ApprovalSnapshot;
const EXPECTED = {
  Korma: { allergens: list(["MILK"], ["CASHEW"]), labels: ["VEGETARIAN"] },
  Salad: { allergens: null, labels: undefined },
  "Kulfi counter": { allergens: list(), labels: [] },
  Drapes: "nothing",
};

describe("customerAllergens", () => {
  it("shows a confirmed list, says when one is not confirmed, and leaves a setup style out", async () => {
    const k = await kitchen();
    const lines = [{ menuItemId: k.dish.id }, { menuItemId: k.salad.id }, { addOnId: k.counter.id }, { addOnId: k.decor.id }, {}, { menuItemId: "gone" }];
    const shown = await customerAllergens(k.org, lines);
    expect(lines.map(shown)).toEqual([EXPECTED.Korma, { allergens: null }, EXPECTED["Kulfi counter"], {}, { allergens: null }, { allergens: null }]);
  });

  it("another kitchen's dish is never described, only called not confirmed", async () => {
    const [mine, theirs] = [await kitchen(), await kitchen()];
    expect((await customerAllergens(mine.org, [{ menuItemId: theirs.dish.id }]))({ menuItemId: theirs.dish.id })).toEqual({ allergens: null });
  });

  it("the storefront's menus and custom menu carry the same", async () => {
    const k = await kitchen();
    const byName = (items: { name: string; allergens?: AllergenSet | null }[]) => Object.fromEntries(items.map((i) => [i.name, i.allergens]));
    const expected = { Korma: list(["MILK"], ["CASHEW"]), Salad: null };
    expect(byName((await listStorefrontMenus(k.org))[0].sections.flatMap((s) => s.items))).toEqual(expected);
    expect(byName((await listCustomMenuSections(k.org, "VEGETARIAN")).flatMap((s) => s.items))).toEqual(expected);
  });
});

describe("the approval page and the quotation page", () => {
  it("freeze the list on the approval, keep it after the dish changes, and then name the dish to the kitchen", async () => {
    const k = await kitchen();
    const order = await createOrder(k.org, await orderInput(k), actorId);
    const sent = await sendMenuForApproval(k.org, { orderId: order.id }, actorId);
    expect(shownBy(await frozen(k.org))).toEqual(EXPECTED);
    expect((await getApprovalFreshness(k.org, sent.menuSelectionId))?.stale).toBe(false);

    // Before the customer answers, the team's "older version" notice says so.
    await updateMenuItem(k.org, k.dish.id, korma(confirmed(list(["MILK", "PEANUT"])), [k.menu.id]), actorId);
    expect((await getApprovalFreshness(k.org, sent.menuSelectionId))?.reasons).toEqual(["Allergens or labels changed (Korma)"]);
    expect(await allergensChangedSinceApproval(k.org, order.id)).toEqual([]);

    await approveViaLink(sent.url.split("/menu-approval/")[1]);
    expect(shownBy(await frozen(k.org))).toEqual(EXPECTED);
    expect(await allergensChangedSinceApproval(k.org, order.id)).toEqual(["Korma"]);

    // Back to what the customer approved: nothing to tell. A finished order is history.
    await updateMenuItem(k.org, k.dish.id, korma(confirmed(list(["MILK"], ["CASHEW"]), ["VEGETARIAN"]), [k.menu.id]), actorId);
    expect(await allergensChangedSinceApproval(k.org, order.id)).toEqual([]);
    await updateMenuItem(k.org, k.dish.id, korma({ manual: list(["MILK"], ["CASHEW"]), labels: [], confirm: null }, [k.menu.id]), actorId);
    expect(await allergensChangedSinceApproval(k.org, order.id)).toEqual(["Korma"]);
    await prisma.order.update({ where: { id: order.id }, data: { status: "COMPLETED" } });
    expect(await allergensChangedSinceApproval(k.org, order.id)).toEqual([]);
  });

  it("the quotation page follows the dish as it is now", async () => {
    const k = await kitchen();
    const { id } = await createQuotation(k.org, await orderInput(k), actorId);
    const read = async () => shownBy(await buildQuotationSnapshot(k.org, (await getQuotation(k.org, id))!));
    expect(await read()).toEqual(EXPECTED);
    await updateMenuItem(k.org, k.dish.id, korma({ manual: list(["MILK"]), labels: ["VEGETARIAN"], confirm: null }, [k.menu.id]), actorId);
    expect((await read()).Korma).toEqual({ allergens: null, labels: undefined });
  });
});

describe("India with the switch off", () => {
  it("adds nothing at all to the snapshots or the storefront", async () => {
    const k = await kitchen("IN");
    const input = await orderInput(k);
    const order = await createOrder(k.org, input, actorId);
    await sendMenuForApproval(k.org, { orderId: order.id }, actorId);
    const quotation = await getQuotation(k.org, (await createQuotation(k.org, input, actorId)).id);
    const all = JSON.stringify([await frozen(k.org), await buildQuotationSnapshot(k.org, quotation!), await listStorefrontMenus(k.org), await listCustomMenuSections(k.org, "VEGETARIAN")]);
    expect(all).toContain("Korma");
    expect(all).not.toMatch(/allergens|labels/);
  });
});
