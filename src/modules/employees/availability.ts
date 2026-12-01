import "server-only";
import { prisma } from "@/lib/db";
import type { MealType, StaffDuty } from "@/generated/prisma/enums";
import { memberName } from "./assignment";

/**
 * Who is booked where (#136, Sharath 2026-12-01: "by day and meal, just warn don't block"). A person is booked for an event when they are
 * on another event whose order is not Cancelled and shares a date and meal with this event's order. When either side has no order or no
 * meals (older data), overlapping dates count instead. Picks are per order, so a person on an order is on all of its meals.
 */
export type PersonRef = { staffMemberId: string } | { memberId: string };
export type Booking = { eventId: string; orderId: string | null; label: string; meals: { date: string; mealType: MealType }[] };
/** No phone numbers: the list goes to every role that may pick, the kitchen role included. */
export type PickablePerson = { key: string; staffMemberId: string | null; memberId: string | null; name: string; defaultDuty: StaffDuty | null; bookings: Booking[] };

const personKey = (p: { staffMemberId?: string | null; memberId?: string | null }) => (p.staffMemberId ? `staff:${p.staffMemberId}` : `member:${p.memberId}`);
const mealKey = (m: { date: Date; mealType: MealType }) => `${m.date.toISOString().slice(0, 10)}|${m.mealType}`;

/** Every given person's bookings that clash with `eventId`, keyed `staff:<id>` / `member:<id>` (an empty list when free). */
export async function bookingsOf(organizationId: string, eventId: string, people: PersonRef[]): Promise<Map<string, Booking[]>> {
  const result = new Map<string, Booking[]>(people.map((p) => [personKey(p), []]));
  if (people.length === 0) return result;
  const target = await prisma.event.findFirstOrThrow({
    where: { id: eventId, organizationId },
    select: { startDate: true, endDate: true, order: { select: { mealPlanEntries: { select: { date: true, mealType: true } } } } },
  });
  const targetMeals = new Set((target.order?.mealPlanEntries ?? []).map(mealKey));
  // Whole calendar days (UTC, as event dates are stored): an event saved with a time of day still meets another on the same date.
  const dayStart = new Date(Date.UTC(target.startDate.getUTCFullYear(), target.startDate.getUTCMonth(), target.startDate.getUTCDate()));
  const dayAfterEnd = new Date(Date.UTC(target.endDate.getUTCFullYear(), target.endDate.getUTCMonth(), target.endDate.getUTCDate() + 1));
  const staffIds = people.flatMap((p) => ("staffMemberId" in p ? [p.staffMemberId] : []));
  const memberIds = people.flatMap((p) => ("memberId" in p ? [p.memberId] : []));
  const others = await prisma.staffAssignment.findMany({
    where: {
      organizationId,
      eventId: { not: eventId },
      OR: [{ staffMemberId: { in: staffIds } }, { memberId: { in: memberIds } }],
      event: { startDate: { lt: dayAfterEnd }, endDate: { gte: dayStart }, OR: [{ orderId: null }, { order: { status: { not: "CANCELLED" } } }] },
    },
    orderBy: { event: { startDate: "asc" } },
    select: { staffMemberId: true, memberId: true, event: { select: { id: true, name: true, orderId: true, order: { select: { orderNumber: true, mealPlanEntries: { select: { date: true, mealType: true }, orderBy: [{ date: "asc" }] } } } } } },
  });
  for (const a of others) {
    const theirMeals = a.event.order?.mealPlanEntries ?? [];
    const byMeal = targetMeals.size > 0 && theirMeals.length > 0;
    const shared = byMeal ? theirMeals.filter((m) => targetMeals.has(mealKey(m))) : [];
    if (byMeal && shared.length === 0) continue;
    result.get(personKey(a))?.push({
      eventId: a.event.id,
      orderId: a.event.orderId,
      label: a.event.order?.orderNumber ?? a.event.name,
      meals: shared.map((m) => ({ date: m.date.toISOString().slice(0, 10), mealType: m.mealType })),
    });
  }
  return result;
}

/** Everyone who can still be picked for `eventId`: active saved staff and team members who sign in (not disabled), each free or booked, by name. */
export async function listPickablePeople(organizationId: string, eventId: string): Promise<PickablePerson[]> {
  const [staff, members, onEvent] = await Promise.all([
    prisma.staffMember.findMany({ where: { organizationId, isActive: true }, select: { id: true, name: true, defaultDuty: true } }),
    prisma.member.findMany({ where: { organizationId, disabledAt: null }, select: { id: true, user: { select: { firstName: true, lastName: true, name: true } } } }),
    prisma.staffAssignment.findMany({ where: { organizationId, eventId }, select: { staffMemberId: true, memberId: true } }),
  ]);
  const taken = new Set(onEvent.map(personKey));
  const people = [
    ...staff.map((s) => ({ key: `staff:${s.id}`, staffMemberId: s.id, memberId: null, name: s.name, defaultDuty: s.defaultDuty })),
    ...members.map((m) => ({ key: `member:${m.id}`, staffMemberId: null, memberId: m.id, name: memberName(m.user), defaultDuty: null })),
  ].filter((p) => !taken.has(p.key));
  const bookings = await bookingsOf(organizationId, eventId, people.map((p): PersonRef => (p.staffMemberId ? { staffMemberId: p.staffMemberId } : { memberId: p.memberId! })));
  return people.map((p) => ({ ...p, bookings: bookings.get(p.key) ?? [] })).sort((a, b) => a.name.localeCompare(b.name));
}
