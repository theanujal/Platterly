import { assertEventOrderNotCompleted } from "@/modules/orders/order-guard";
import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import { ValidationError } from "@/lib/errors";
import type { StaffDuty } from "@/generated/prisma/enums";
import { STAFF_DUTIES, isStaffDuty } from "./duty";
import { MAX_STAFF_COUNT } from "./staff-count-limits";
import { listManagerSuggestions } from "./assignment";

export { MAX_STAFF_COUNT };

export type StaffCounts = Record<StaffDuty, number>;

const zero = (): StaffCounts => Object.fromEntries(STAFF_DUTIES.map((d) => [d, 0])) as StaffCounts;

/** Staffing as numbers (AJ, 2026-10-04): how many people per duty for one event. A duty with no row is zero. */
export async function getStaffCounts(organizationId: string, eventId: string): Promise<StaffCounts> {
  const rows = await prisma.eventStaffCount.findMany({ where: { organizationId, eventId }, select: { duty: true, count: true } });
  const counts = zero();
  for (const row of rows) counts[row.duty] = row.count;
  return counts;
}

/** Headcount per event for the Staffing page, one query for the whole list. */
export async function totalsByEvent(organizationId: string, eventIds: string[]): Promise<Map<string, number>> {
  const rows = await prisma.eventStaffCount.groupBy({ by: ["eventId"], where: { organizationId, eventId: { in: eventIds } }, _sum: { count: true } });
  return new Map(rows.map((r) => [r.eventId, r._sum.count ?? 0]));
}

/** Event Manager name as typed (AJ, 2026-10-14); blank clears it. Shared by the Staff page and the order's Staffing tab. */
export async function saveEventManager(organizationId: string, eventId: string, name: string, actorUserId: string) {
  await assertEventOrderNotCompleted(organizationId, eventId);
  const next = name.trim();
  if (next.length > 100) throw new ValidationError("Keep the Event Manager name under 100 characters.", { key: "staffing.errors.managerTooLong" });
  const before = await prisma.event.findFirstOrThrow({ where: { id: eventId, organizationId }, select: { eventManagerName: true } });
  if ((before.eventManagerName ?? "") === next) return;
  // A new name must be a team member with access or a staff member whose duty is Event Manager (AJ, 2026-10-16); clearing it is always allowed.
  if (next && !(await listManagerSuggestions(organizationId)).includes(next)) throw new ValidationError("Pick the Event Manager from the list: a team member with access, or a staff member whose duty is Event Manager.", { key: "staffing.errors.managerFromList" });
  await prisma.event.update({ where: { id: eventId }, data: { eventManagerName: next || null } });
  await audit({ organizationId, actorUserId, action: "event.event_manager_updated", recordType: "Event", recordId: eventId, before: { eventManagerName: before.eventManagerName }, after: { eventManagerName: next || null } });
}

/** Replaces the event's numbers. Zero removes the row; an unknown duty or a non-whole number is refused. */
export async function saveStaffCounts(organizationId: string, eventId: string, input: Record<string, number>, actorUserId: string) {
  await assertEventOrderNotCompleted(organizationId, eventId);
  const entries = Object.entries(input);
  for (const [duty, count] of entries) {
    if (!isStaffDuty(duty)) throw new ValidationError("Choose a duty from the list.", { key: "staffing.errors.dutyFromList" });
    if (!Number.isInteger(count) || count < 0 || count > MAX_STAFF_COUNT) throw new ValidationError(`Enter a whole number from 0 to ${MAX_STAFF_COUNT}.`, { key: "staffing.errors.wholeNumber", params: { max: MAX_STAFF_COUNT } });
  }
  await prisma.event.findFirstOrThrow({ where: { id: eventId, organizationId }, select: { id: true } });
  const before = await getStaffCounts(organizationId, eventId);
  await prisma.$transaction(
    entries.flatMap(([duty, count]) => {
      const key = { eventId_duty: { eventId, duty: duty as StaffDuty } };
      return count === 0
        ? [prisma.eventStaffCount.deleteMany({ where: { organizationId, eventId, duty: duty as StaffDuty } })]
        : [prisma.eventStaffCount.upsert({ where: key, create: { organizationId, eventId, duty: duty as StaffDuty, count }, update: { count } })];
    }),
  );
  const after = await getStaffCounts(organizationId, eventId);
  await audit({ organizationId, actorUserId, action: "event.staff_counts_updated", recordType: "Event", recordId: eventId, before, after });
  return after;
}
