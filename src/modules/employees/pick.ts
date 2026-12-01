import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { assertEventAtMyLocationById, assertStaffAssignmentAtMyLocation } from "@/modules/locations/active-location";
import { OrderCompletedError } from "@/modules/orders/order-guard";
import { StaffAssignmentError, assignStaff, removeAssignment } from "./assignment";
import type { Booking } from "./availability";
import { isStaffDuty } from "./duty";

export type PickResult = { ok: true; assignmentId: string; bookings: Booking[] } | { ok: false; error: string };

const refused = (error: unknown): { ok: false; error: string } | null =>
  error instanceof StaffAssignmentError || error instanceof OrderCompletedError ? { ok: false, error: error.message } : null;

/**
 * Picks one named person for a duty on an order's event (#136), shared by the web's Staffing card (`staff/event-ops-actions.ts`) and the app
 * (`/api/mobile/v1/staffing/...`), so both follow the same rules (mobile plan, decision 2). The caller checks `staffing: ["edit"]` first. Another
 * business's event, or a location the person is held away from, is a 404 (thrown). A clash is only reported back (`bookings`), never refused.
 */
export async function pickPerson(organizationId: string, userId: string, eventId: string, input: { person: unknown; duty: unknown }): Promise<PickResult> {
  if ((await prisma.event.count({ where: { id: eventId, organizationId } })) === 0) notFound();
  await assertEventAtMyLocationById(organizationId, userId, eventId);
  if (typeof input.duty !== "string" || !isStaffDuty(input.duty)) return { ok: false, error: "Choose a duty." };
  const person = (input.person ?? {}) as { staffMemberId?: unknown; memberId?: unknown };
  const staffMemberId = typeof person.staffMemberId === "string" && person.staffMemberId ? person.staffMemberId : undefined;
  const memberId = typeof person.memberId === "string" && person.memberId ? person.memberId : undefined;
  if (Boolean(staffMemberId) === Boolean(memberId)) return { ok: false, error: "Choose one person." };
  try {
    const { assignment, conflicts } = await assignStaff(organizationId, eventId, { staffMemberId, memberId, duty: input.duty }, userId);
    return { ok: true, assignmentId: assignment.id, bookings: conflicts };
  } catch (error) {
    const answer = refused(error);
    if (answer) return answer;
    throw error;
  }
}

/** Takes a pick off again. Same callers and checks as `pickPerson`. */
export async function unpickPerson(organizationId: string, userId: string, assignmentId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if ((await prisma.staffAssignment.count({ where: { id: assignmentId, organizationId } })) === 0) notFound();
  await assertStaffAssignmentAtMyLocation(organizationId, userId, assignmentId);
  try {
    await removeAssignment(organizationId, assignmentId, userId);
    return { ok: true };
  } catch (error) {
    const answer = refused(error);
    if (answer) return answer;
    throw error;
  }
}
