import type { DashboardSnapshot } from "@/app/(app)/dashboard/_data";
import type { getOrder, listOverdueOrders } from "@/modules/orders/order";
import type { listOrderPayments } from "@/modules/payments/payment";
import type { listMembers } from "@/modules/team/team";
import { getGuestCount } from "@/modules/orders/order-card";
import type { getKitchenPrepSheet, listKitchenProductionBoard } from "@/modules/menu-approvals/menu-approval";

/** What the person may see on the dashboard: the web page's own checks (orders, inventory and kitchen view; the orderPrices and paymentDetails keys). */
export type DashboardAccess = { orders: boolean; inventory: boolean; kitchen: boolean; orderPrices: boolean; paymentDetails: boolean };

/**
 * The app's dashboard (mobile plan, decision 2: whitelist serializers). Only named fields leave the server, and a section or field the role may not see
 * is left out altogether, never sent as 0, so the app can't show a misleading zero.
 */
export function dashboardForApp(s: DashboardSnapshot, can: DashboardAccess) {
  const row = (r: DashboardSnapshot["orderTabs"]["today"]["rows"][number]) => ({
    id: r.id,
    orderNumber: r.orderNumber,
    customerName: r.customerName,
    eventTypeName: r.eventTypeName,
    eventStartDate: r.eventStartDate.toISOString(),
    guests: r.guests,
    status: r.status,
    ...(can.orderPrices ? { total: r.total } : {}),
    ...(can.paymentDetails ? { paymentStatus: r.paymentStatus } : {}),
  });
  return {
    ...(can.orders && {
      orders: { active: s.activeOrders, needsReview: s.pendingReviewOrders, awaitingApproval: s.awaitingApprovalOrders, upcomingEvents: s.upcomingEventsCount },
      today: { count: s.orderTabs.today.count, rows: s.orderTabs.today.rows.map(row) },
    }),
    ...(can.orders && can.paymentDetails && {
      money: { outstanding: s.outstandingBalance, outstandingOrders: s.outstandingOrdersCount, overdue: { count: s.overdue.count, amount: s.overdue.amount } },
    }),
    ...((can.orders || can.kitchen) && { kitchenWorkload: s.kitchenWorkload }),
    ...(can.inventory && { inventory: { lowStock: s.inventory.lowStock, expiringSoon: s.inventory.expiringSoon, expired: s.inventory.expired } }),
  };
}

type Money = { orderPrices: boolean; paymentDetails: boolean };
type GuestFields = { totalParticipants: number | null; adultCount: number | null; childBelow5Count: number | null; child5To10Count: number | null };

/** One row of the app's Orders list: no customer contact on a list, money only with its key. */
export function orderRowForApp(
  o: GuestFields & { id: string; orderNumber: string | null; customer: { name: string }; eventType: { name: string } | null; eventStartDate: Date; eventEndDate: Date; status: string; total: unknown; paymentStatus: string },
  can: Money,
) {
  return {
    id: o.id,
    orderNumber: o.orderNumber,
    customerName: o.customer.name,
    eventTypeName: o.eventType?.name ?? null,
    eventStartDate: o.eventStartDate.toISOString(),
    eventEndDate: o.eventEndDate.toISOString(),
    guests: getGuestCount(o),
    status: o.status,
    ...(can.orderPrices ? { total: Number(o.total) } : {}),
    ...(can.paymentDetails ? { paymentStatus: o.paymentStatus } : {}),
  };
}

type OrderForApp = NonNullable<Awaited<ReturnType<typeof getOrder>>>;

/**
 * The app's order page, read-only. Customer contact and the event address only for someone who can edit orders (the web's full order page); a
 * view-only role gets the restricted view's fields (`orderPageMode` "approval-only"). Money follows the orderPrices / paymentDetails keys.
 */
export function orderDetailForApp(
  o: OrderForApp,
  approval: { status: string; kitchenProductionStatus: string } | null,
  can: Money & { contacts: boolean; showLocation: boolean },
) {
  const money = {
    ...(can.orderPrices ? { total: Number(o.total) } : {}),
    ...(can.paymentDetails ? { advance: Number(o.advance), balance: Number(o.balance), paymentStatus: o.paymentStatus } : {}),
  };
  return {
    id: o.id,
    // The order's event, for its staffing (#136).
    eventId: o.events[0]?.id ?? null,
    orderNumber: o.orderNumber,
    status: o.status,
    orderKind: o.orderKind,
    customer: can.contacts ? { name: o.customer.name, phone: o.customer.phone, email: o.customer.email } : { name: o.customer.name },
    eventTypeName: o.eventType?.name ?? null,
    eventStartDate: o.eventStartDate.toISOString(),
    eventEndDate: o.eventEndDate.toISOString(),
    venue: o.venue,
    ...(can.contacts ? { eventAddress: o.eventAddress } : {}),
    guests: { total: getGuestCount(o) ?? 0, adults: o.adultCount ?? 0, below5: o.childBelow5Count ?? 0, from5to10: o.child5To10Count ?? 0 },
    meals: o.mealPlanEntries.map((m) => ({ date: m.date.toISOString(), mealType: m.mealType, menuName: m.menu?.name ?? null })),
    ...(can.showLocation ? { location: o.events[0]?.assignedKitchen?.name ?? null } : {}),
    menuApproval: approval ? { status: approval.status, kitchenStage: approval.kitchenProductionStatus } : null,
    ...(Object.keys(money).length > 0 ? { money } : {}),
  };
}

type PaymentRow = Awaited<ReturnType<typeof listOrderPayments>>[number];

/** The order's payments, as the web order page's payments panel lists them (only for the paymentDetails key, on the full order page). */
export function paymentRowForApp(p: PaymentRow) {
  return { id: p.id, amount: Number(p.amount), type: p.type, method: p.method, source: p.source, status: p.status, receivedAt: p.receivedAt.toISOString(), reference: p.reference, receiptNumber: p.receipt?.number ?? null };
}

type OverdueRow = Awaited<ReturnType<typeof listOverdueOrders>>[number];

/** One row of the web's Overdue Payments page: the same fields it shows, the customer's phone included (the page shows it to everyone who may open it). */
export function overdueRowForApp(r: OverdueRow) {
  return {
    id: r.id,
    orderNumber: r.orderNumber,
    customer: { name: r.customer.name, phone: r.customer.phone },
    eventTypeName: r.eventType?.name ?? null,
    eventEndDate: r.eventEndDate.toISOString(),
    venue: r.venue,
    total: r.total,
    paid: r.paid,
    balance: r.balance,
    daysOverdue: r.daysOverdue,
  };
}

type BoardItem = Awaited<ReturnType<typeof listKitchenProductionBoard>>[number];

/** The app's kitchen board: one locked menu per row, no customer contact (the kitchen role has no customers access). */
export function kitchenBoardItemForApp(s: BoardItem, showLocation: boolean) {
  return {
    id: s.id,
    stage: s.kitchenProductionStatus,
    customerName: s.event.customer.name,
    orderNumber: s.event.order?.orderNumber ?? null,
    eventTypeName: s.event.eventType.name,
    date: s.event.startDate.toISOString(),
    guests: s.event.guestCount,
    notes: s.event.notes,
    ...(showLocation ? { location: s.event.assignedKitchen?.name ?? null } : {}),
  };
}

type PrepSheet = NonNullable<Awaited<ReturnType<typeof getKitchenPrepSheet>>>;

/** The app's prep sheet: what to cook per meal (dish names and quantities only: no prices, no images), plus the preparation notes. */
export function prepSheetForApp(sheet: PrepSheet, can: { updateStage: boolean; pdf: boolean; showLocation: boolean }) {
  const { selection, meals, guests, extraPercent, isMultiOrder, kitchenNotes } = sheet;
  const { event } = selection;
  return {
    id: selection.id,
    eventId: selection.event.id,
    stage: selection.kitchenProductionStatus,
    orderNumber: event.order?.orderNumber ?? null,
    customerName: event.customer.name,
    eventTypeName: event.eventType.name,
    date: event.startDate.toISOString(),
    guests,
    extraPercent,
    isMultiOrder,
    ...(can.showLocation ? { location: event.assignedKitchen?.name ?? null } : {}),
    notes: [kitchenNotes, event.notes].filter((n): n is string => Boolean(n?.trim())),
    meals: meals.map((m) => ({
      date: m.date.toISOString(),
      mealType: m.mealType,
      menuName: m.menuName,
      categories: m.categories.map((c) => ({ name: c.name, items: c.items.map((i) => ({ name: i.name, guestQuantity: i.guestQuantity, cookQuantity: i.cookQuantity })) })),
    })),
    can: { updateStage: can.updateStage, pdf: can.pdf },
  };
}

type TeamMember = Awaited<ReturnType<typeof listMembers>>[number];

/** One row of the web's Team Members tab, after `applyTeamPrivacy`: a hidden email arrives as "" and is left out; the location only when locations are on (the owner has none). */
export function memberForApp(m: TeamMember, viewerId: string, locationsOn: boolean) {
  return {
    id: m.id,
    name: m.user.name,
    ...(m.user.email ? { email: m.user.email } : {}),
    role: m.role,
    ...(locationsOn && m.role !== "owner" ? { location: m.location?.name ?? null } : {}),
    disabled: m.disabledAt != null,
    you: m.userId === viewerId,
    joinedAt: m.createdAt.toISOString(),
  };
}
