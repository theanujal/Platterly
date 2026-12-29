import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { todayStartInZone } from "@/lib/time/timezone";
import { createExpense, listExpenses } from "@/modules/expenses/expense";
import { resolveApprovalLink, sendMenuForApproval } from "@/modules/menu-approvals/approval-link";
import { cleanupWorlds, newBusiness, orgIds } from "@/modules/menu-approvals/__tests__/phase2-world";
import { getDeletedOrder, listDeletedOrders, recallOrder } from "@/modules/orders/deleted-orders";
import { createOrder, deleteOrder, getOrder, listOrders, syncOrderEvent, updateOrder } from "@/modules/orders/order";
import { PlanLimitError } from "@/modules/subscriptions/limits";

// #220: recalling a deleted order on a new date. Real database, nothing mocked.

type Business = Awaited<ReturnType<typeof newBusiness>>;
const planIds: string[] = [];

afterEach(async () => {
  const inOrgs = { where: { organizationId: { in: orgIds } } };
  await prisma.notification.deleteMany(inOrgs);
  await prisma.expense.deleteMany(inOrgs);
  await prisma.subscription.deleteMany(inOrgs);
  await prisma.event.deleteMany(inOrgs);
  await prisma.staffMember.deleteMany(inOrgs);
  await cleanupWorlds();
  await prisma.subscriptionPlan.deleteMany({ where: { id: { in: planIds } } });
  planIds.length = 0;
});

const DAY = 86_400_000;
const today = () => todayStartInZone(new Date()).getTime();
const inDays = (n: number) => new Date(today() + n * DAY);
const iso = (date: Date) => date.toISOString().slice(0, 10);
const tokenOf = (url: string) => url.split("/").pop()!;
const refusal = (promise: Promise<unknown>) => promise.then(() => null, (error: Error & { key?: string }) => error);

/** A three-day order, lunch and dinner every day, starting `start` days from today. */
async function threeDayOrder(b: Business, start = 10) {
  const days = [inDays(start), inDays(start + 1), inDays(start + 2)];
  const order = await createOrder(
    b.org.id,
    {
      customerId: b.customer.id, eventTypeId: b.eventType.id, eventStartDate: days[0], eventEndDate: days[2], totalParticipants: 100, adultCount: 100, individualPricingEnabled: true, discount: 50,
      mealPlanEntries: days.flatMap((date, i) => [{ date, mealType: "LUNCH" as const, price: 100 + i }, { date, mealType: "DINNER" as const, price: 200 + i }]),
    },
    b.owner.user.id,
  );
  await syncOrderEvent(b.org.id, order.id, b.owner.user.id);
  return order;
}
const mealsOf = async (orderId: string) => (await prisma.mealPlanEntry.findMany({ where: { orderId }, orderBy: [{ date: "asc" }, { mealType: "asc" }] })).map((m) => `${iso(m.date)} ${m.mealType} ${Number(m.price)}`);

describe("recallOrder: the new date", () => {
  it.each([1, -1, 40])("moves every day of a three-day order by %i day(s), even onto its own old days", async (shift) => {
    const b = await newBusiness();
    const order = await threeDayOrder(b);
    for (const date of [inDays(10), inDays(11), inDays(12)]) {
      await prisma.orderEventVenue.create({ data: { orderId: order.id, date, mealType: "LUNCH", venueType: "HOME", venue: iso(date), eventAddress: "1 Road", venueContactName: "A", venueContactPhone: "9" } });
    }
    const event = await prisma.event.findFirstOrThrow({ where: { orderId: order.id } });
    const task = await prisma.eventTask.create({ data: { organizationId: b.org.id, eventId: event.id, title: "Buy flowers", dueDate: inDays(9), done: true, completedAt: new Date() } });
    const before = await mealsOf(order.id);

    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    await recallOrder(b.org.id, order.id, inDays(10 + shift), b.owner.user.id);

    const after = (await getOrder(b.org.id, order.id))!;
    expect([iso(after.eventStartDate), iso(after.eventEndDate)]).toEqual([iso(inDays(10 + shift)), iso(inDays(12 + shift))]);
    // The same meals with the same prices, each day moved by the same number of days.
    expect(await mealsOf(order.id)).toEqual(before.map((m) => m.replace(/^\S+/, (day) => iso(new Date(Date.parse(day) + shift * DAY)))));
    expect(after.eventVenues.map((v) => iso(v.date)).sort()).toEqual([10, 11, 12].map((n) => iso(inDays(n + shift))));
    expect(after.eventVenues.every((v) => iso(v.date) === iso(new Date(Date.parse(v.venue) + shift * DAY)))).toBe(true); // each venue stayed with its own day
    expect([iso(after.events[0].startDate), iso(after.events[0].endDate)]).toEqual([iso(inDays(10 + shift)), iso(inDays(12 + shift))]);
    const moved = await prisma.eventTask.findUniqueOrThrow({ where: { id: task.id } });
    expect([iso(moved.dueDate!), moved.done, moved.completedAt]).toEqual([iso(inDays(9 + shift)), false, null]);
  });

  it("takes today, refuses yesterday and a date that is no date, and then leaves the order deleted", async () => {
    const b = await newBusiness();
    const order = await threeDayOrder(b);
    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    expect((await refusal(recallOrder(b.org.id, order.id, inDays(-1), b.owner.user.id)))?.key).toBe("orders.form.errors.dateInPast");
    expect((await refusal(recallOrder(b.org.id, order.id, new Date("nonsense"), b.owner.user.id)))?.key).toBe("orders.errors.startDateRequired");
    expect(await getOrder(b.org.id, order.id)).toBeNull();
    await recallOrder(b.org.id, order.id, inDays(0), b.owner.user.id);
    expect(iso((await getOrder(b.org.id, order.id))!.eventStartDate)).toBe(iso(inDays(0)));
  });
});

describe("recallOrder: what comes back", () => {
  it("keeps the number and every amount, and starts over as Pending Review with the menu to approve again", async () => {
    const b = await newBusiness();
    const order = await threeDayOrder(b);
    const sent = await sendMenuForApproval(b.org.id, { orderId: order.id }, b.owner.user.id);
    await prisma.menuSelection.update({ where: { id: sent.menuSelectionId }, data: { status: "CUSTOMER_APPROVED", submittedAt: new Date(), customerRequestNote: "Less spicy" } });
    await prisma.order.update({ where: { id: order.id }, data: { status: "APPROVED", taxExtra: true, taxLines: [{ name: "GST", rate: 5, amount: 42.8 }], taxTotal: 42.8, total: 898.8, balance: 898.8 } });
    const money = ({ orderNumber, subtotal, discount, taxLines, taxTotal, total, advance, balance }: NonNullable<Awaited<ReturnType<typeof getOrder>>>) => JSON.stringify({ orderNumber, subtotal, discount, taxLines, taxTotal, total, advance, balance });
    const before = money((await getOrder(b.org.id, order.id))!);

    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    const messages = await prisma.notification.count({ where: { organizationId: b.org.id } });
    await recallOrder(b.org.id, order.id, inDays(30), b.owner.user.id);

    const after = (await getOrder(b.org.id, order.id))!;
    expect(money(after)).toBe(before);
    expect([after.status, after.deletedAt, after.deletedByUserId]).toEqual(["PENDING_REVIEW", null, null]);
    const selection = await prisma.menuSelection.findUniqueOrThrow({ where: { id: sent.menuSelectionId } });
    expect([selection.status, selection.kitchenProductionStatus, selection.submittedAt, selection.lockedAt, selection.customerRequestNote]).toEqual(["DRAFT", "PENDING", null, null, null]);
    expect(await prisma.menuVersion.count({ where: { menuSelectionId: selection.id, supersededAt: null } })).toBe(0);
    expect(await prisma.notification.count({ where: { organizationId: b.org.id } })).toBe(messages); // nobody was messaged
    expect((await resolveApprovalLink(tokenOf(sent.url))).ok).toBe(false); // the old link stays dead

    const again = await sendMenuForApproval(b.org.id, { orderId: order.id }, b.owner.user.id);
    expect([again.versionNumber, (await resolveApprovalLink(tokenOf(again.url))).ok]).toEqual([2, true]);
    const history = await prisma.statusChange.findFirstOrThrow({ where: { orderId: order.id, source: "MANUAL" } });
    expect([history.fromStatus, history.toStatus, history.reason, history.actorName]).toEqual(["APPROVED", "PENDING_REVIEW", "Recalled from Deleted Orders", "owner"]);
    expect(await prisma.auditLog.count({ where: { organizationId: b.org.id, action: "order.recall", recordId: order.id } })).toBe(1);
  });

  it("brings the expenses, staff numbers and tasks back, and takes off the people and the vehicle of the old date", async () => {
    const b = await newBusiness();
    const order = await threeDayOrder(b);
    const eventId = (await prisma.event.findFirstOrThrow({ where: { orderId: order.id } })).id;
    const mani = await prisma.staffMember.create({ data: { organizationId: b.org.id, name: "Mani" } });
    const booked = await prisma.staffAssignment.create({ data: { organizationId: b.org.id, eventId, staffMemberId: mani.id, duty: "SERVING" } });
    await prisma.eventTask.create({ data: { organizationId: b.org.id, eventId, title: "Serve", assignmentId: booked.id } });
    await prisma.eventStaffCount.create({ data: { organizationId: b.org.id, eventId, duty: "SERVING", count: 4 } });
    await prisma.eventLogistics.create({ data: { organizationId: b.org.id, eventId, driverName: "Ravi" } });
    await createExpense(b.org.id, order.id, { category: "FOOD", amount: 200, spentAt: inDays(1) }, b.owner.user.id);

    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    await recallOrder(b.org.id, order.id, inDays(30), b.owner.user.id);

    expect(await listExpenses(b.org.id)).toHaveLength(1);
    expect(await prisma.staffAssignment.count({ where: { eventId } })).toBe(0);
    expect(await prisma.eventLogistics.count({ where: { eventId } })).toBe(0);
    expect((await prisma.eventStaffCount.findFirstOrThrow({ where: { eventId } })).count).toBe(4);
    expect((await prisma.eventTask.findFirstOrThrow({ where: { eventId } })).assignmentId).toBeNull();
  });

  it("a Cancelled order the kitchen had closed comes back open and can be edited", async () => {
    const b = await newBusiness();
    const { order, selection } = await b.makeOrder();
    await prisma.menuSelection.update({ where: { id: selection.id }, data: { status: "FINAL_LOCKED", kitchenProductionStatus: "CANCELLED", lockedAt: new Date() } });
    await prisma.order.update({ where: { id: order.id }, data: { status: "CANCELLED" } });
    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    await recallOrder(b.org.id, order.id, inDays(30), b.owner.user.id);
    const back = (await getOrder(b.org.id, order.id))!;
    expect(back.status).toBe("PENDING_REVIEW");
    const saved = await updateOrder(b.org.id, order.id, { customerId: back.customerId, eventTypeId: back.eventTypeId, eventStartDate: back.eventStartDate, eventEndDate: back.eventEndDate, totalParticipants: 120, adultCount: 100, individualPricingEnabled: true, notes: "Changed after the recall" }, b.owner.user.id);
    expect(saved.notes).toBe("Changed after the recall");
  });

  it("a reminder sent for the old date no longer counts as sent, so the daily job can send one for the new date", async () => {
    const b = await newBusiness();
    const order = await threeDayOrder(b, 2);
    const reminders = () => prisma.notification.count({ where: { organizationId: b.org.id, event: "event.reminder", payload: { path: ["dedupeKey"], equals: `${order.id}:reminder:2` } } });
    // What the daily job leaves behind when it has sent the "2 days before" reminder.
    await prisma.notification.create({ data: { organizationId: b.org.id, channel: "EMAIL", event: "event.reminder", payload: { dedupeKey: `${order.id}:reminder:2` } } });
    await prisma.notification.create({ data: { organizationId: b.org.id, channel: "IN_APP", event: "order.new_alert", payload: { title: "No key" } } });
    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    await recallOrder(b.org.id, order.id, inDays(30), b.owner.user.id);
    expect(await reminders()).toBe(0);
    expect(await prisma.notification.count({ where: { organizationId: b.org.id, event: { in: ["event.reminder", "order.new_alert"] } } })).toBeGreaterThanOrEqual(2); // the messages themselves are kept
  });
});

describe("recallOrder: refusals", () => {
  it("two recalls at once: one wins, the other is told; a live order cannot be recalled", async () => {
    const b = await newBusiness();
    const order = await threeDayOrder(b);
    expect((await refusal(recallOrder(b.org.id, order.id, inDays(20), b.owner.user.id)))?.key).toBe("orders.errors.alreadyRecalled");
    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    const results = await Promise.all([20, 25].map((n) => refusal(recallOrder(b.org.id, order.id, inDays(n), b.owner.user.id))));
    expect(results.filter((r) => r === null)).toHaveLength(1);
    expect(results.find((r) => r !== null)?.key).toBe("orders.errors.alreadyRecalled");
    const back = (await getOrder(b.org.id, order.id))!;
    // Moved once, by the winner: the meals agree with the order's own dates.
    expect((await mealsOf(order.id))[0]).toContain(iso(back.eventStartDate));
    expect([iso(inDays(20)), iso(inDays(25))]).toContain(iso(back.eventStartDate));
  });

  it("the plan's order limit counts a recall like a new order", async () => {
    const b = await newBusiness();
    const { order } = await b.makeOrder();
    await deleteOrder(b.org.id, order.id, b.owner.user.id);
    await b.makeOrder();
    const plan = await prisma.subscriptionPlan.create({ data: { code: `rec-${crypto.randomUUID().slice(0, 8)}`, name: "Small", isTrial: false, maxOrders: 1 } });
    planIds.push(plan.id);
    await prisma.subscription.create({ data: { organizationId: b.org.id, subscriptionPlanId: plan.id, status: "ACTIVE" } });
    expect(await refusal(recallOrder(b.org.id, order.id, inDays(20), b.owner.user.id))).toBeInstanceOf(PlanLimitError);
    expect(await listDeletedOrders(b.org.id)).toHaveLength(1);
  });

  it("another kitchen can neither see nor recall it", async () => {
    const a = await newBusiness();
    const b = await newBusiness();
    const { order } = await a.makeOrder();
    await deleteOrder(a.org.id, order.id, a.owner.user.id);
    expect(await listDeletedOrders(b.org.id)).toEqual([]);
    expect(await getDeletedOrder(b.org.id, order.id)).toBeNull();
    expect((await refusal(recallOrder(b.org.id, order.id, inDays(20), b.owner.user.id)))?.key).toBe("orders.errors.alreadyRecalled");
    expect(await getDeletedOrder(a.org.id, order.id)).not.toBeNull();
  });
});

describe("the deleted orders list", () => {
  it("shows only deleted orders, the last deleted first, with who and when, and only the chosen location's", async () => {
    const b = await newBusiness();
    const branch = await prisma.branch.create({ data: { organizationId: b.org.id, name: "Main", isDefault: true } });
    const north = await prisma.kitchen.create({ data: { organizationId: b.org.id, branchId: branch.id, name: "North", isDefault: true } });
    const south = await prisma.kitchen.create({ data: { organizationId: b.org.id, branchId: branch.id, name: "South" } });
    const [first, second, kept] = [await b.makeOrder(), await b.makeOrder(), await b.makeOrder()];
    await prisma.event.updateMany({ where: { orderId: first.order.id }, data: { assignedKitchenId: north.id } });
    await prisma.event.updateMany({ where: { orderId: second.order.id }, data: { assignedKitchenId: south.id } });
    await deleteOrder(b.org.id, first.order.id, b.owner.user.id);
    await deleteOrder(b.org.id, second.order.id, b.owner.user.id);

    const rows = await listDeletedOrders(b.org.id);
    expect(rows.map((r) => r.id)).toEqual([second.order.id, first.order.id]);
    expect([rows[0].deletedByName, rows[0].customer.name, rows[0].deletedAt instanceof Date]).toEqual(["owner", "Anoop", true]);
    expect((await listDeletedOrders(b.org.id, north.id)).map((r) => r.id)).toEqual([first.order.id]);
    expect(await getDeletedOrder(b.org.id, first.order.id, south.id)).toBeNull();
    expect((await getDeletedOrder(b.org.id, first.order.id, north.id))?.mealPlanEntries).toHaveLength(1);
    expect(await getDeletedOrder(b.org.id, kept.order.id)).toBeNull();
    expect((await listOrders(b.org.id)).map((o) => o.id)).toEqual([kept.order.id]);
  });
});
