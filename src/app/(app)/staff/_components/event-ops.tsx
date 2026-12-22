import { getTranslations } from "next-intl/server";
import { hasPermission } from "@/lib/auth/require-session";
import { listEventAssignments, listManagerSuggestions } from "@/modules/employees/assignment";
import { listPickablePeople } from "@/modules/employees/availability";
import { prisma } from "@/lib/db";
import { getStaffCounts } from "@/modules/employees/staff-counts";
import { getDeliveryAddress, getLogisticsSlots, listLogistics } from "@/modules/logistics/logistics";
import { MEAL_LABEL } from "@/modules/orders/event-slots";
import { StaffingCountsCard } from "./staffing-counts-card";
import { LogisticsCard, type LogisticsEntry } from "./logistics-card";

const toLocalInput = (d: Date | null) => (d ? d.toISOString().slice(0, 16) : "");

/**
 * Everything the kitchen team enters for one event, in one place: how many people per duty, and the dispatch and setup
 * details. Used by the event staffing page (which the kitchen role can open) and by the Staffing tab on the order.
 * Staffing and logistics notes live under Additional Details on the order, not here. An order with two or more events gets a logistics
 * record for each, and logistics opens once the order is sent to the kitchen.
 */
export async function EventOps({ organizationId, eventId, orderId }: { organizationId: string; eventId: string; orderId: string | null }) {
  const canEdit = await hasPermission({ staffing: ["edit"] }, organizationId);
  const [counts, event, suggestions, rows, address, { orderStatus, slots }, picks, people] = await Promise.all([
    getStaffCounts(organizationId, eventId),
    prisma.event.findFirstOrThrow({ where: { id: eventId, organizationId }, select: { eventManagerName: true, startDate: true } }),
    listManagerSuggestions(organizationId),
    listLogistics(organizationId, eventId),
    getDeliveryAddress(organizationId, orderId),
    getLogisticsSlots(organizationId, eventId),
    listEventAssignments(organizationId, eventId),
    // Only someone who may pick needs the list of people and their bookings.
    canEdit ? listPickablePeople(organizationId, eventId) : Promise.resolve([]),
  ]);
  // The events' titles ("Day 1 · Lunch", or just "Lunch" on one day) in the person's language; the server's own copy stays English.
  const [t, tMeal] = await Promise.all([getTranslations("orders.form"), getTranslations("mealType")]);
  const slotDates = [...new Set(slots.map((slot) => slot.date))];
  const meal = (mealType: string) => (mealType in MEAL_LABEL ? tMeal(mealType as Parameters<typeof tMeal>[0]) : mealType);
  const slotTitle = (slot: (typeof slots)[number]) => (slotDates.length > 1 ? t("slotTitle", { day: slotDates.indexOf(slot.date) + 1, meal: meal(slot.mealType) }) : meal(slot.mealType));

  const entries: Record<string, LogisticsEntry> = Object.fromEntries(
    rows.map((row) => [
      row.slotKey,
      {
        dispatchedAt: row.dispatchedAt?.toISOString() ?? null,
        deliveredAt: row.deliveredAt?.toISOString() ?? null,
        form: {
          vehicleType: row.vehicleType ?? "",
          vehicleNumber: row.vehicleNumber ?? "",
          driverName: row.driverName ?? "",
          driverPhone: row.driverPhone ?? "",
          dispatchPlannedAt: toLocalInput(row.dispatchPlannedAt),
          dispatchStatus: row.dispatchStatus,
          setupStatus: row.setupStatus,
          setupTime: toLocalInput(row.setupTime),
        },
      },
    ]),
  );

  return (
    <div className="flex flex-col gap-4">
      <StaffingCountsCard orderId={orderId} eventId={eventId} initial={counts} eventManager={event.eventManagerName ?? ""} suggestions={suggestions}
        canEdit={canEdit}
        picks={picks.map((p) => ({ id: p.id, name: p.name, duty: p.duty }))}
        people={people.map((p) => ({ key: p.key, staffMemberId: p.staffMemberId, memberId: p.memberId, name: p.name, defaultDuty: p.defaultDuty, bookings: p.bookings.map((b) => ({ label: b.label, meals: b.meals })) }))}
      />
      <LogisticsCard
        orderId={orderId}
        eventId={eventId}
        canEdit={canEdit}
        // Logistics opens once the order is sent to the kitchen; an event with no order is not held to it.
        state={orderStatus === null || orderStatus === "SENT_TO_KITCHEN" ? "open" : orderStatus === "COMPLETED" ? "completed" : "notYet"}
        slots={slots.map((slot) => ({ key: slot.key, date: slot.date, title: slotTitle(slot) }))}
        // Event dates are stored as UTC midnight: the ISO day is the event's own day (#138).
        eventDate={event.startDate.toISOString().slice(0, 10)}
        entries={entries}
        address={address}
      />
    </div>
  );
}
