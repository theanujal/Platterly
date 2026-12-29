import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma, prismaWithDeleted } from "@/lib/db";
import { getDashboardSnapshot } from "@/app/(app)/dashboard/_data";
import { deleteCustomer, getCustomer, getCustomerTimeline, listCustomers } from "@/modules/customers/customer";
import { listUpcomingSchedule } from "@/modules/employees/assignment";
import { listPickablePeople } from "@/modules/employees/availability";
import { deleteStaffMember, listStaffMembers } from "@/modules/employees/staff-member";
import { listEvents } from "@/modules/events/event";
import { deleteEventType } from "@/modules/events/event-type";
import { listExpenses, listProfitability } from "@/modules/expenses/expense";
import { deleteInventoryItem } from "@/modules/inventory/inventory";
import { listKitchenProductionBoard, listKitchenProductionQueue, listMenuSelectionsForKitchen } from "@/modules/menu-approvals/menu-approval";
import { getCalendarData, getOrderCountsByDay } from "@/modules/orders/calendar";
import { getPartialPaymentsOverview, listOrders } from "@/modules/orders/order";
import { getProductionPlan } from "@/modules/production/production";
import { getQuotation, listQuotations } from "@/modules/quotations/quotation";
import { loadFinanceReport, loadStorefrontReport } from "@/modules/reports/more-reports";
import { loadEventsReport, loadSalesReport } from "@/modules/reports/reports";
import { deleteSupplier, getSupplierProfile, listSuppliers, updateSupplier } from "@/modules/suppliers/supplier";
import { todayStartInZone } from "@/lib/time/timezone";

/**
 * #220: every list, count and report is read three times: before an order exists, with it, and with it deleted. It must change
 * when the order arrives (so the check really looks at that view) and be exactly as before once the order is deleted.
 */
const orgId = crypto.randomUUID();
const userId = crypto.randomUUID();
const tomorrow = new Date(todayStartInZone(new Date()).getTime() + 86_400_000);
const iso = tomorrow.toISOString().slice(0, 10);
const ALL_TIME = { from: null, to: null };
let ids: { customer: string; eventType: string; item: string; staff: string; supplier: string; quotation: string; otherEvent: string };
let before: Record<string, unknown>;
let withOrder: Record<string, unknown>;
let afterDelete: Record<string, unknown>;

async function readViews(): Promise<Record<string, unknown>> {
  const scope = { organizationId: orgId };
  const views = {
    orders: await listOrders(orgId),
    overdue: await getPartialPaymentsOverview(orgId),
    calendar: await getCalendarData(orgId, iso, iso),
    calendarCounts: await getOrderCountsByDay(orgId, iso, iso),
    dashboard: await getDashboardSnapshot(orgId),
    kitchenBoard: await listKitchenProductionBoard(orgId),
    kitchenQueue: await listKitchenProductionQueue(orgId),
    menuApprovals: await listMenuSelectionsForKitchen(orgId),
    productionPlan: await getProductionPlan(orgId),
    staffSchedule: await listUpcomingSchedule(orgId),
    staffList: await listStaffMembers(orgId),
    staffAvailability: await listPickablePeople(orgId, ids.otherEvent),
    events: await listEvents(orgId),
    expenses: await listExpenses(orgId),
    profitability: await listProfitability(orgId),
    salesReport: await loadSalesReport(scope, ALL_TIME),
    eventsReport: await loadEventsReport(scope, ALL_TIME),
    financeReport: await loadFinanceReport(scope, ALL_TIME),
    storefrontReport: await loadStorefrontReport(scope, ALL_TIME),
    customers: await listCustomers(orgId),
    customersOnly: (await listCustomers(orgId, { status: "CUSTOMER" })).map((c) => c.id),
    leadsOnly: (await listCustomers(orgId, { status: "LEAD" })).map((c) => c.id),
    customer: await getCustomer(orgId, ids.customer),
    customerTimeline: await getCustomerTimeline(orgId, ids.customer),
    suppliers: await listSuppliers(orgId),
    supplier: await getSupplierProfile(orgId, ids.supplier),
    quotations: await listQuotations(orgId, { excludeConverted: true }),
    quotationOrder: (await getQuotation(orgId, ids.quotation))?.order ?? null,
  };
  return JSON.parse(JSON.stringify(views));
}

beforeAll(async () => {
  await prisma.organization.create({ data: { id: orgId, name: "Hidden Orders Test", slug: `hidden-${orgId.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date() } });
  await prisma.user.create({ data: { id: userId, name: "Owner", email: `o-${userId}@example.test`, emailVerified: true } });
  const customer = await prisma.customer.create({ data: { organizationId: orgId, name: "Asha", phone: "+919900000002" } });
  const eventType = await prisma.eventType.create({ data: { organizationId: orgId, name: "Wedding" } });
  const otherType = await prisma.eventType.create({ data: { organizationId: orgId, name: "Birthday" } });
  const otherCustomer = await prisma.customer.create({ data: { organizationId: orgId, name: "Ravi", phone: "+919900000003" } });
  const item = await prisma.inventory.create({ data: { organizationId: orgId, name: "Rice", category: "Dry", unit: "kg" } });
  const staff = await prisma.staffMember.create({ data: { organizationId: orgId, name: "Mani" } });
  const supplier = await prisma.supplier.create({ data: { organizationId: orgId, name: "Fresh Mart" } });
  const quotation = await prisma.quotation.create({ data: { organizationId: orgId, customerId: otherCustomer.id, status: "ACCEPTED" } });
  const otherEvent = await prisma.event.create({ data: { organizationId: orgId, customerId: otherCustomer.id, eventTypeId: otherType.id, name: "Own event", startDate: tomorrow, endDate: tomorrow } });
  ids = { customer: customer.id, eventType: eventType.id, item: item.id, staff: staff.id, supplier: supplier.id, quotation: quotation.id, otherEvent: otherEvent.id };
  before = await readViews();

  const order = await prisma.order.create({
    data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, quotationId: quotation.id, orderNumber: "HID-0001", eventStartDate: tomorrow, eventEndDate: tomorrow, subtotal: 1000, total: 1000, balance: 1000, totalParticipants: 50, status: "SENT_TO_KITCHEN" },
  });
  const event = await prisma.event.create({ data: { organizationId: orgId, customerId: customer.id, eventTypeId: eventType.id, orderId: order.id, name: "Asha's Event", startDate: tomorrow, endDate: tomorrow, guestCount: 50 } });
  await prisma.mealPlanEntry.create({ data: { orderId: order.id, date: tomorrow, mealType: "LUNCH" } });
  await prisma.menuSelection.create({ data: { organizationId: orgId, eventId: event.id, status: "FINAL_LOCKED" } });
  await prisma.eventRequiredInventory.create({ data: { eventId: event.id, inventoryId: item.id, quantity: 20 } });
  await prisma.staffAssignment.create({ data: { organizationId: orgId, eventId: event.id, staffMemberId: staff.id, duty: "SERVING" } });
  await prisma.expense.create({ data: { organizationId: orgId, orderId: order.id, supplierId: supplier.id, supplierName: "Fresh Mart", category: "FOOD", amount: 200, spentAt: tomorrow } });
  withOrder = await readViews();

  await prismaWithDeleted.order.update({ where: { id: order.id }, data: { deletedAt: new Date() } });
  afterDelete = await readViews();
}, 60_000);

afterAll(async () => {
  await prisma.auditLog.deleteMany({ where: { organizationId: orgId } });
  await prisma.event.deleteMany({ where: { organizationId: orgId } });
  await prisma.order.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.delete({ where: { id: orgId } });
  await prisma.user.delete({ where: { id: userId } });
});

const VIEWS = [
  "orders", "overdue", "calendar", "calendarCounts", "dashboard", "kitchenBoard", "kitchenQueue", "menuApprovals", "productionPlan", "staffSchedule", "staffList", "staffAvailability",
  "events", "expenses", "profitability", "salesReport", "eventsReport", "financeReport", "storefrontReport", "customers", "customersOnly", "leadsOnly", "customer", "customerTimeline",
  "suppliers", "supplier", "quotations", "quotationOrder",
];

describe("a deleted order leaves every view as if it never existed", () => {
  it("lists every view read", () => expect(Object.keys(before).sort()).toEqual([...VIEWS].sort()));

  it.each(VIEWS)("%s", (view) => {
    expect(withOrder[view], `${view} does not show the order at all, so this check proves nothing`).not.toEqual(before[view]);
    expect(afterDelete[view]).toEqual(before[view]);
  });
});

describe("what a deleted order still uses cannot be deleted", () => {
  it("customer, event type, stock item, staff member and supplier are refused in words", async () => {
    await expect(deleteCustomer(orgId, ids.customer, userId)).rejects.toThrow(/1 order.*Mark them Inactive/);
    await expect(deleteEventType(orgId, ids.eventType, userId)).rejects.toThrow(/1 Event\(s\) and can't be deleted/);
    await expect(deleteInventoryItem(orgId, ids.item, userId)).rejects.toThrow(/required by 1 Event/);
    await expect(deleteStaffMember(orgId, ids.staff, userId)).rejects.toThrow(/scheduled on 1 event/);
    await expect(deleteSupplier(orgId, ids.supplier, userId)).rejects.toThrow(/1 expense\(s\)/);
  });

  it("a renamed supplier is renamed on the deleted order's expenses too", async () => {
    await updateSupplier(orgId, ids.supplier, { name: "Fresher Mart" }, userId);
    expect((await prismaWithDeleted.expense.findFirstOrThrow({ where: { organizationId: orgId } })).supplierName).toBe("Fresher Mart");
  });
});
