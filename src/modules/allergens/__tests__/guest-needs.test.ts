import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { GuestNeed } from "@platterly/contract/allergens";
import { prisma } from "@/lib/db";
import { createOrder, updateOrder, type OrderInput } from "@/modules/orders/order";
import { convertQuotationToOrder, createQuotation, updateQuotation, type QuotationInput } from "@/modules/quotations/quotation";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { getKitchenPrepSheet } from "@/modules/menu-approvals/menu-approval";
import { prepSheetForApp } from "@/modules/mobile-api/serialize";
import { getProductionPlan } from "@/modules/production/production";
import { setGuestNeeds } from "../guest-needs";
import { NO_ALLERGENS, NO_FACTS } from "../dish-state";
import { createTranslator } from "next-intl";
import en from "../../../../packages/messages/en.json";
import { dishMarks, EMPTY_NEED, needRows, needsField, needsFromField, needSummaries, needText, parseGuestNeeds, type ServedDish } from "../need-state";

// W6b Task 5: what the guests need, and which dishes clash with it.
const orgIds: string[] = [];
let actorId = "";
const peanut = (guests = 3, note?: string): GuestNeed => ({ kind: "ALLERGY", code: "PEANUT", guests, ...(note ? { note } : {}) });
const vegan: GuestNeed = { kind: "DIET", code: "VEGAN", guests: 5 };
const other: GuestNeed = { kind: "OTHER", text: "No raw onion", guests: 1 };

const makeWorld = async (countryCode = "GB") => {
  const org = crypto.randomUUID();
  orgIds.push(org);
  await prisma.organization.create({ data: { id: org, name: `Needs ${countryCode}`, slug: `gn-${org.slice(0, 8)}`, createdAt: new Date(), countryCode } });
  const customer = await prisma.customer.create({ data: { organizationId: org, name: "Asha", phone: "+447700900123" } });
  return { org, customerId: customer.id };
};
const day = new Date("2030-05-01T00:00:00Z");
const order = (customerId: string, more: Partial<OrderInput> = {}): OrderInput => ({ customerId, eventStartDate: day, eventEndDate: day, adultCount: 10, totalParticipants: 10, ...more });
const quote = (customerId: string, more: Partial<QuotationInput> = {}): QuotationInput => ({ customerId, eventStartDate: day, eventEndDate: day, adultCount: 10, totalParticipants: 10, ...more });
const stored = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, select: { guestNeeds: true, guestNeedsUpdatedAt: true } });

beforeAll(async () => {
  actorId = (await prisma.user.create({ data: { id: crypto.randomUUID(), name: "Owner", email: `gn-${crypto.randomUUID()}@example.test`, emailVerified: true } })).id;
});
afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.order.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.quotation.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { id: actorId } });
});

describe("reading the form", () => {
  it("keeps the three kinds, trims text and drops an empty note", () => {
    expect(parseGuestNeeds([{ ...peanut(), note: "  " }, vegan, { ...other, text: " No raw onion " }], 10)).toEqual([peanut(), vegan, other]);
  });

  it("takes a count from 1 to the order's guests, and any count while the guests are not known", () => {
    for (const guests of [0, -1, 1.5, 11, "3", null]) expect(() => parseGuestNeeds([{ ...vegan, guests }], 10), String(guests)).toThrow();
    expect(parseGuestNeeds([peanut(10)], 10)).toHaveLength(1);
    expect(parseGuestNeeds([peanut(500)], null)).toHaveLength(1);
  });

  it("refuses anything it cannot read instead of dropping it", () => {
    for (const bad of [null, "x", {}, [null], [{ kind: "ALLERGY", code: "KIWI", guests: 1 }], [{ kind: "DIET", code: "PEANUT", guests: 1 }], [{ kind: "OTHER", text: " ", guests: 1 }], [{ kind: "OTHER", text: "x".repeat(201), guests: 1 }]]) {
      expect(() => parseGuestNeeds(bad, 10), JSON.stringify(bad)).toThrow();
    }
    expect(() => parseGuestNeeds(Array.from({ length: 21 }, () => other), 10)).toThrow("20");
  });
});

describe("the form's field", () => {
  it("comes back as the same needs, leaves out an untouched line and refuses a half-filled one", () => {
    const needs = [peanut(3, "Severe"), vegan, other];
    expect(parseGuestNeeds(needsFromField(needsField([...needRows(needs), EMPTY_NEED])), 10)).toEqual(needs);
    for (const half of [{ ...EMPTY_NEED, what: "ALLERGY:PEANUT" }, { ...EMPTY_NEED, guests: "2" }, { ...EMPTY_NEED, text: "Severe" }]) {
      expect(() => parseGuestNeeds(needsFromField(needsField([half])), 10)).toThrow();
    }
    expect(() => parseGuestNeeds(needsFromField("{oops"), 10)).toThrow();
  });
});

describe("the wording", () => {
  const t = createTranslator({ locale: "en", messages: en, namespace: "allergens" }) as unknown as Parameters<typeof needText>[1];
  const none = { contains: [], mayContain: [], notConfirmed: [], suits: [] };
  it("says what clashes, and never that a dish is safe", () => {
    expect(needText({ ...none, need: peanut(3, "Severe"), contains: ["Satay"], notConfirmed: ["Platter"] }, t)).toEqual({ title: "Peanut allergy, 3 guests (Severe)", lines: ["Contains: Satay", "Not confirmed: Platter"] });
    expect(needText({ ...none, need: peanut(1) }, t)).toEqual({ title: "Peanut allergy, 1 guest", lines: ["No dish on this menu lists it."] });
    expect(needText({ ...none, need: vegan, suits: ["Dal", "Salad"] }, t).lines).toEqual(["Marked Vegan: Dal, Salad"]);
    expect(needText({ ...none, need: vegan }, t).lines).toEqual(["No dish is marked Vegan."]);
    expect(needText({ ...none, need: other }, t)).toEqual({ title: "No raw onion, 1 guest", lines: ["Not compared with the dishes."] });
  });
});

describe("the clash summary", () => {
  const dish = (name: string, more: Partial<NonNullable<ServedDish["state"]>> = {}): ServedDish => ({ name, state: { ...NO_FACTS, allergens: NO_ALLERGENS, labels: [], confirmed: true, ...more } });
  const satay = dish("Chicken Satay", { allergens: { contains: ["PEANUT"], mayContain: [] } });
  const noodles = dish("Pad Thai", { allergens: { contains: [], mayContain: ["PEANUT"] } });
  const dal = dish("Chana Masala", { labels: ["VEGAN"] });
  const platter = dish("Dessert Platter", { confirmed: false });
  const typed: ServedDish = { name: "Chef's special", state: null };

  it("sorts the dishes for an allergy, and never stays silent about one nobody confirmed", () => {
    expect(needSummaries([peanut()], [satay, noodles, dal, platter, typed, satay])).toEqual([
      { need: peanut(), contains: ["Chicken Satay"], mayContain: ["Pad Thai"], notConfirmed: ["Dessert Platter", "Chef's special"], suits: [] },
    ]);
  });

  it("lists the dishes that suit a diet, and only repeats a free-text need", () => {
    expect(needSummaries([vegan, other], [satay, dal, typed])).toEqual([
      { need: vegan, contains: [], mayContain: [], notConfirmed: [], suits: ["Chana Masala"] },
      { need: other, contains: [], mayContain: [], notConfirmed: [], suits: [] },
    ]);
  });

  it("marks a dish for each allergy it clashes with, not for a diet", () => {
    expect(dishMarks([peanut(), vegan, other], satay)).toEqual([{ code: "PEANUT", clash: "CONTAINS" }]);
    expect(dishMarks([peanut()], typed)).toEqual([{ code: "PEANUT", clash: "NOT_CONFIRMED" }]);
    expect(dishMarks([peanut()], dal)).toEqual([]);
  });
});

describe("saving on an order", () => {
  it("accepts them on a locked order, and a normal save leaves them alone", async () => {
    const { org, customerId } = await makeWorld();
    const { id } = await createOrder(org, order(customerId, { guestNeeds: [peanut()] }), actorId);
    expect((await stored(id)).guestNeeds).toEqual([peanut()]);
    await updateOrder(org, id, order(customerId, { notes: "Later" }), actorId);
    expect((await stored(id)).guestNeeds).toEqual([peanut()]);
    await prisma.order.update({ where: { id }, data: { status: "SENT_TO_KITCHEN" } });
    await expect(updateOrder(org, id, order(customerId), actorId)).rejects.toThrow();
    await setGuestNeeds(org, id, [peanut(4), vegan], actorId);
    expect((await stored(id)).guestNeeds).toEqual([peanut(4), vegan]);
  });

  it("moves the date and logs before and after only on a real change", async () => {
    const { org, customerId } = await makeWorld();
    const { id } = await createOrder(org, order(customerId), actorId);
    expect(await stored(id)).toEqual({ guestNeeds: null, guestNeedsUpdatedAt: null });
    await setGuestNeeds(org, id, [], actorId);
    expect((await stored(id)).guestNeedsUpdatedAt).toBeNull();
    await setGuestNeeds(org, id, [peanut()], actorId);
    const first = (await stored(id)).guestNeedsUpdatedAt;
    expect(first).toBeInstanceOf(Date);
    await setGuestNeeds(org, id, [peanut()], actorId);
    expect((await stored(id)).guestNeedsUpdatedAt).toEqual(first);
    await setGuestNeeds(org, id, [], actorId);
    const log = await prisma.auditLog.findMany({ where: { organizationId: org, action: "order.guest_needs" }, orderBy: { createdAt: "asc" } });
    expect(log.map((l) => [l.before, l.after])).toEqual([
      [{ guestNeeds: [] }, { guestNeeds: [peanut()] }],
      [{ guestNeeds: [peanut()] }, { guestNeeds: [] }],
    ]);
  });

  it("refuses more guests than the order has, a closed order and another kitchen's order", async () => {
    const [mine, theirs] = [await makeWorld(), await makeWorld()];
    const { id } = await createOrder(theirs.org, order(theirs.customerId), actorId);
    await expect(setGuestNeeds(theirs.org, id, [peanut(11)], actorId)).rejects.toThrow("10");
    await expect(setGuestNeeds(mine.org, id, [peanut()], actorId)).rejects.toThrow();
    for (const status of ["COMPLETED", "CANCELLED"] as const) {
      await prisma.order.update({ where: { id }, data: { status } });
      await expect(setGuestNeeds(theirs.org, id, [peanut()], actorId), status).rejects.toThrow();
    }
    expect((await stored(id)).guestNeeds).toBeNull();
  });

  it("India with the switch off ignores what is sent", async () => {
    const { org, customerId } = await makeWorld("IN");
    const { id } = await createOrder(org, order(customerId, { guestNeeds: [peanut()] }), actorId);
    await setGuestNeeds(org, id, [peanut()], actorId);
    expect(await stored(id)).toEqual({ guestNeeds: null, guestNeedsUpdatedAt: null });
  });
});

describe("what the kitchen sees", () => {
  /** An order for today with its kitchen: a confirmed peanut dish, one nobody confirmed, a line with no dish behind it, and drapes. */
  async function withKitchen(countryCode = "GB") {
    const { org, customerId } = await makeWorld(countryCode);
    const today = todayStartInZone(new Date(), await getTenantTimeZone(org));
    const list = { contains: ["PEANUT"], mayContain: [] };
    const satay = await prisma.menuItem.create({ data: { organizationId: org, name: "Satay", foodType: "VEGETARIAN", price: 1, allergens: list, allergensConfirmed: list, allergensConfirmedAt: new Date() } });
    const platter = await prisma.menuItem.create({ data: { organizationId: org, name: "Platter", foodType: "VEGETARIAN", price: 1 } });
    const drapes = await prisma.addOn.create({ data: { organizationId: org, name: "Drapes", type: "SETUP_STYLE", priceType: "FIXED", price: 1 } });
    const eventType = await prisma.eventType.create({ data: { organizationId: org, name: "Wedding" } });
    const { id } = await createOrder(org, order(customerId, { eventStartDate: today, eventEndDate: today }), actorId);
    await prisma.order.update({ where: { id }, data: { status: "SENT_TO_KITCHEN" } });
    const meal = await prisma.mealPlanEntry.create({ data: { orderId: id, date: today, mealType: "LUNCH" } });
    const line = { orderId: id, mealPlanEntryId: meal.id, unitPrice: 1, quantity: 1 };
    for (const data of [
      { ...line, itemType: "MENU_ITEM" as const, menuItemId: satay.id, name: "Satay" },
      { ...line, itemType: "MENU_ITEM" as const, menuItemId: platter.id, name: "Platter" },
      { ...line, itemType: "MENU_ITEM" as const, name: "Special" },
      { ...line, itemType: "ADD_ON" as const, addOnId: drapes.id, name: "Drapes" },
    ]) await prisma.orderItem.create({ data });
    const event = await prisma.event.create({ data: { organizationId: org, orderId: id, customerId, eventTypeId: eventType.id, name: "Lunch", startDate: today, endDate: today, guestCount: 10 } });
    const selection = await prisma.menuSelection.create({ data: { organizationId: org, eventId: event.id, status: "FINAL_LOCKED" } });
    const read = async () => (await getKitchenPrepSheet(org, selection.id))!;
    return { org, id, read };
  }
  const can = { updateStage: false, pdf: false, showLocation: false };

  it("the sheet, the app and Production carry the clashes, and setup is not food", async () => {
    const { org, id, read } = await withKitchen();
    await setGuestNeeds(org, id, [peanut()], actorId);
    const sheet = await read();
    const summary = { need: peanut(), contains: ["Satay"], mayContain: [], notConfirmed: ["Platter", "Special"], suits: [] };
    expect(sheet.needs).toEqual({ summaries: [summary], updatedAt: expect.any(Date) });
    const rows = sheet.meals.flatMap((m) => m.categories.flatMap((c) => c.items));
    expect(Object.fromEntries(rows.map((r) => [r.name, r.marks]))).toEqual({
      Satay: [{ code: "PEANUT", clash: "CONTAINS" }],
      Platter: [{ code: "PEANUT", clash: "NOT_CONFIRMED" }],
      Special: [{ code: "PEANUT", clash: "NOT_CONFIRMED" }],
      Drapes: undefined,
    });
    expect(prepSheetForApp(sheet, can).needs).toEqual({ summaries: [summary], updatedAt: sheet.needs!.updatedAt!.toISOString() });
    expect((await getProductionPlan(org)).orders.map((o) => o.needs)).toEqual([[summary]]);
  });

  it("with no needs, or in India with the switch off, nothing is added anywhere", async () => {
    const { org, id, read } = await withKitchen("IN");
    await prisma.order.update({ where: { id }, data: { guestNeeds: [peanut()] } });
    const sheet = await read();
    expect("needs" in sheet).toBe(false);
    const app = prepSheetForApp(sheet, can);
    expect("needs" in app).toBe(false);
    for (const row of app.meals.flatMap((m) => m.categories.flatMap((c) => c.items))) expect(Object.keys(row)).toEqual(["name", "guestQuantity", "cookQuantity"]);
    expect((await getProductionPlan(org)).orders.map((o) => "needs" in o)).toEqual([false]);
  });
});

describe("a quotation", () => {
  it("keeps them on a save that does not send them, and hands them to its order", async () => {
    const { org, customerId } = await makeWorld();
    const { id } = await createQuotation(org, quote(customerId, { guestNeeds: [peanut(3, "Severe")] }), actorId);
    await updateQuotation(org, id, quote(customerId), actorId);
    expect((await prisma.quotation.findUniqueOrThrow({ where: { id } })).guestNeeds).toEqual([peanut(3, "Severe")]);
    await updateQuotation(org, id, quote(customerId, { guestNeeds: [vegan] }), actorId);
    await prisma.quotation.update({ where: { id }, data: { status: "ACCEPTED" } });
    const made = await convertQuotationToOrder(org, id, actorId);
    expect((await stored(made.id)).guestNeeds).toEqual([vegan]);
  });
});
