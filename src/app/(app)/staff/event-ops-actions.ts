"use server";

import { assertEventAtMyLocationById } from "@/modules/locations/active-location";
import { getTranslations } from "next-intl/server";
import { userMessage, ValidationError, type Translate } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { saveStaffCounts, saveEventManager } from "@/modules/employees/staff-counts";
import { saveLogistics } from "@/modules/logistics/logistics";
import { DISPATCH_STATUSES, SETUP_STATUSES } from "@/modules/logistics/labels";
import { pickPerson, unpickPerson, type PickResult } from "@/modules/employees/pick";
import type { PersonRef } from "@/modules/employees/availability";
import type { DispatchStatus, SetupStatus, StaffDuty } from "@/generated/prisma/enums";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** The person's translator over the whole catalog, loosely typed for keys carried by the errors (as invoices/actions.ts). */
const translator = async () => (await getTranslations()) as unknown as Translate;

/** A refusal in the person's language by its key; anything internal as "Something went wrong." (L2 area 6, Task 4). */
const fail = async (error: unknown): Promise<{ ok: false; error: string }> => {
  const t = await translator();
  return { ok: false, error: userMessage(error, t("orders.errors.somethingWrong"), t) };
};

function refresh(orderId: string | null) {
  if (orderId) revalidatePath(`/orders/${orderId}`);
  revalidatePath("/staff");
  revalidatePath("/staff/events/[eventId]", "page");
}

/** A date or date-time typed in a form, kept exactly as typed (no time-zone shift): stored and shown as the same clock time. */
const naive = (value: string): Date | null => {
  if (!value) return null;
  // "2026-12-01" or "2026-12-01T14:30" from a date / datetime-local input.
  const iso = value.length === 10 ? `${value}T00:00:00Z` : `${value}:00Z`;
  return new Date(iso);
};

export async function saveStaffCountsAction(orderId: string | null, eventId: string, counts: Record<string, number>, eventManager: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  await assertEventAtMyLocationById(organizationId, session.user.id, eventId);
  try {
    await saveEventManager(organizationId, eventId, eventManager, session.user.id);
    await saveStaffCounts(organizationId, eventId, counts, session.user.id);
  } catch (error) {
    return await fail(error);
  }
  refresh(orderId);
  return { ok: true };
}

export interface LogisticsForm {
  vehicleType: string;
  vehicleNumber: string;
  driverName: string;
  driverPhone: string;
  dispatchPlannedAt: string;
  dispatchStatus: string;
  setupStatus: string;
  setupTime: string;
}

/** `slotKey` is the event (a day and a meal) when the order has two or more; left empty it is the event's own record. */
export async function saveLogisticsAction(orderId: string | null, eventId: string, form: LogisticsForm, slotKey = ""): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  await assertEventAtMyLocationById(organizationId, session.user.id, eventId);
  try {
    if (!DISPATCH_STATUSES.includes(form.dispatchStatus as DispatchStatus) || !SETUP_STATUSES.includes(form.setupStatus as SetupStatus)) throw new ValidationError("Choose a status.", { key: "staffing.errors.chooseStatus" });
    await saveLogistics(
      organizationId,
      eventId,
      {
        vehicleType: form.vehicleType,
        vehicleNumber: form.vehicleNumber,
        driverName: form.driverName,
        driverPhone: form.driverPhone,
        dispatchPlannedAt: naive(form.dispatchPlannedAt),
        dispatchStatus: form.dispatchStatus as DispatchStatus,
        setupStatus: form.setupStatus as SetupStatus,
        setupTime: naive(form.setupTime),
      },
      session.user.id,
      slotKey,
    );
  } catch (error) {
    return await fail(error);
  }
  refresh(orderId);
  return { ok: true };
}

/** Picks a named person for a duty on the order (#136). A clash with another order's meal comes back in `bookings`: a warning, never a refusal. */
export async function assignStaffAction(orderId: string | null, eventId: string, person: PersonRef, duty: StaffDuty): Promise<PickResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  const result = await pickPerson(organizationId, session.user.id, eventId, { person, duty }, await translator());
  if (result.ok) refresh(orderId);
  return result;
}

export async function removeAssignmentAction(orderId: string | null, assignmentId: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  const result = await unpickPerson(organizationId, session.user.id, assignmentId, await translator());
  if (result.ok) refresh(orderId);
  return result;
}
