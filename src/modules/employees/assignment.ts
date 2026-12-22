import { assertEventOrderNotCompleted, assertAssignmentOrderNotCompleted } from "@/modules/orders/order-guard";
import "server-only";
import { prisma } from "@/lib/db";
import { KeyedError } from "@/lib/errors";
import { audit } from "@/lib/audit/audit";
import { RULES, validateInput } from "@/lib/validation";
import type { StaffDuty } from "@/generated/prisma/enums";
import { isAnyStaffDuty, staffingStatus } from "./duty";
import { onStaffAssigned } from "@/modules/notifications/triggers";
import { bookingsOf } from "./availability";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";

/** A refusal for people; `key` words it in their language on the web (L2 area 6, decision 2), `message` stays English for the app. */
export class StaffAssignmentError extends KeyedError {}

export interface AssignInput {
  /** Exactly one of these. */
  staffMemberId?: string;
  memberId?: string;
  duty: StaffDuty;
  notes?: string;
}

export const memberName = (user: { firstName: string | null; lastName: string | null; name: string }) => [user.firstName, user.lastName].filter(Boolean).join(" ").trim() || user.name;

/** Team members with a login who can be scheduled (not disabled). */
export async function listAssignableMembers(organizationId: string) {
  const members = await prisma.member.findMany({ where: { organizationId, disabledAt: null }, include: { user: { select: { firstName: true, lastName: true, name: true } } }, orderBy: { createdAt: "asc" } });
  return members.map((m) => ({ id: m.id, name: memberName(m.user), role: m.role }));
}

/**
 * Who else has this person on a clashing event (same date and meal, see `availability.ts`). Only a heads-up for the kitchen team: nothing
 * stops a double booking, because only they know whether it is real (a split shift, two halls next door).
 */
async function findConflicts(organizationId: string, eventId: string, person: { staffMemberId?: string; memberId?: string }) {
  const ref = person.staffMemberId ? { staffMemberId: person.staffMemberId } : { memberId: person.memberId! };
  return (await bookingsOf(organizationId, eventId, [ref])).values().next().value ?? [];
}

export async function assignStaff(organizationId: string, eventId: string, input: AssignInput, actorUserId: string) {
  await assertEventOrderNotCompleted(organizationId, eventId);
  validateInput(input, RULES.staffAssignment);
  if (!isAnyStaffDuty(input.duty)) throw new StaffAssignmentError("Choose a duty.", { key: "staffing.errors.chooseDuty" });
  if (Boolean(input.staffMemberId) === Boolean(input.memberId)) throw new StaffAssignmentError("Choose one person.", { key: "staffing.errors.chooseOne" });
  await prisma.event.findFirstOrThrow({ where: { id: eventId, organizationId }, select: { id: true } });

  let label: string;
  if (input.staffMemberId) {
    const person = await prisma.staffMember.findFirst({ where: { id: input.staffMemberId, organizationId } });
    if (!person) throw new StaffAssignmentError("That person was not found.", { key: "staffing.errors.personNotFound" });
    if (!person.isActive) throw new StaffAssignmentError(`${person.name} is marked inactive.`, { key: "staffing.errors.inactive", params: { name: person.name } });
    label = person.name;
  } else {
    const member = await prisma.member.findFirst({ where: { id: input.memberId, organizationId, disabledAt: null }, include: { user: { select: { firstName: true, lastName: true, name: true } } } });
    if (!member) throw new StaffAssignmentError("That team member was not found.", { key: "staffing.errors.memberNotFound" });
    label = memberName(member.user);
  }

  const duplicate = await prisma.staffAssignment.findFirst({ where: { eventId, ...(input.staffMemberId ? { staffMemberId: input.staffMemberId } : { memberId: input.memberId }) }, select: { id: true } });
  if (duplicate) throw new StaffAssignmentError(`${label} is already on this event.`, { key: "staffing.errors.duplicate", params: { name: label } });

  // The check above and this create are not atomic: a second pick at the same moment hits the unique key, and gets the same answer.
  const assignment = await prisma.staffAssignment
    .create({
      data: { organizationId, eventId, staffMemberId: input.staffMemberId ?? null, memberId: input.memberId ?? null, duty: input.duty, notes: input.notes?.trim() || null, createdByUserId: actorUserId },
    })
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "P2002") throw new StaffAssignmentError(`${label} is already on this event.`, { key: "staffing.errors.duplicate", params: { name: label } });
      throw error;
    });
  await audit({ organizationId, actorUserId, action: "staff_assignment.create", recordType: "StaffAssignment", recordId: assignment.id, after: { eventId, person: label, duty: input.duty } });
  await onStaffAssigned(organizationId, eventId, input.memberId ?? null, input.duty, actorUserId);
  return { assignment, conflicts: await findConflicts(organizationId, eventId, input) };
}

export async function updateAssignment(organizationId: string, id: string, input: { duty: StaffDuty; notes?: string }, actorUserId: string) {
  await assertAssignmentOrderNotCompleted(organizationId, id);
  validateInput(input, RULES.staffAssignment);
  if (!isAnyStaffDuty(input.duty)) throw new StaffAssignmentError("Choose a duty.", { key: "staffing.errors.chooseDuty" });
  const before = await prisma.staffAssignment.findFirstOrThrow({ where: { id, organizationId } });
  const after = await prisma.staffAssignment.update({ where: { id }, data: { duty: input.duty, notes: input.notes?.trim() || null } });
  await audit({ organizationId, actorUserId, action: "staff_assignment.update", recordType: "StaffAssignment", recordId: id, before: { duty: before.duty }, after: { duty: after.duty } });
  return after;
}

export async function removeAssignment(organizationId: string, id: string, actorUserId: string) {
  await assertAssignmentOrderNotCompleted(organizationId, id);
  const before = await prisma.staffAssignment.findFirstOrThrow({ where: { id, organizationId } });
  await prisma.staffAssignment.delete({ where: { id } });
  await audit({ organizationId, actorUserId, action: "staff_assignment.delete", recordType: "StaffAssignment", recordId: id, before: { eventId: before.eventId, duty: before.duty } });
}

/** Everyone on one event, with names resolved, grouped by the order of duties. */
export async function listEventAssignments(organizationId: string, eventId: string) {
  const rows = await prisma.staffAssignment.findMany({ where: { organizationId, eventId }, orderBy: { createdAt: "asc" }, include: { staffMember: { select: { name: true, phone: true } } } });
  const memberIds = rows.flatMap((r) => (r.memberId ? [r.memberId] : []));
  const members = memberIds.length ? await prisma.member.findMany({ where: { id: { in: memberIds }, organizationId }, include: { user: { select: { firstName: true, lastName: true, name: true, phone: true } } } }) : [];
  const byId = new Map(members.map((m) => [m.id, m]));
  return rows.map((r) => {
    const member = r.memberId ? byId.get(r.memberId) : undefined;
    return {
      id: r.id,
      duty: r.duty,
      notes: r.notes,
      hasLogin: r.memberId !== null,
      name: r.staffMember?.name ?? (member ? memberName(member.user) : "Former team member"),
      phone: r.staffMember?.phone ?? member?.user.phone ?? null,
      staffMemberId: r.staffMemberId,
      memberId: r.memberId,
    };
  });
}

/** Events in the next `days` days with who and how many each needs, so the kitchen team can see what still needs filling. */
export async function listUpcomingSchedule(organizationId: string, days = 3) {
  // Event dates are stored as calendar days at UTC midnight, so the window is the kitchen's today (not the server's) in UTC terms too.
  const start = todayStartInZone(new Date(), await getTenantTimeZone(organizationId));
  const end = new Date(start.getTime() + (days + 1) * 86_400_000);
  const events = await prisma.event.findMany({
    where: { organizationId, endDate: { gte: start }, startDate: { lt: end }, OR: [{ orderId: null }, { order: { status: { notIn: ["CANCELLED", "COMPLETED"] } } }] },
    orderBy: { startDate: "asc" },
    include: { order: { select: { id: true, orderNumber: true } }, customer: { select: { name: true } }, staffCounts: { select: { duty: true, count: true } } },
  });
  return events.map((e) => {
    const counts = Object.fromEntries(e.staffCounts.map((c) => [c.duty, c.count])) as Partial<Record<StaffDuty, number>>;
    return { id: e.id, orderId: e.order?.id ?? null, orderNumber: e.order?.orderNumber ?? null, name: e.name, customer: e.customer.name, startDate: e.startDate, guestCount: e.guestCount, eventManagerName: e.eventManagerName, staffing: staffingStatus(e.eventManagerName, counts) };
  });
}

/**
 * Who can be an event's Event Manager (AJ, 2026-10-16): a team member with access, or a staff member whose usual duty is Event
 * Manager. Nobody else is offered, and a name outside this list is refused when it is saved.
 */
export async function listManagerSuggestions(organizationId: string) {
  const [staff, members] = await Promise.all([
    prisma.staffMember.findMany({ where: { organizationId, isActive: true, defaultDuty: "EVENT_MANAGER" }, select: { name: true } }),
    listAssignableMembers(organizationId),
  ]);
  return [...new Set([...members.map((m) => m.name), ...staff.map((s) => s.name)])].sort((a, b) => a.localeCompare(b));
}
