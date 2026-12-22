"use server";

import { getTranslations } from "next-intl/server";
import { userMessage, ValidationError, type Translate } from "@/lib/errors";
import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { createStaffMember, updateStaffMember, deleteStaffMember } from "@/modules/employees/staff-member";
import { isAnyStaffDuty } from "@/modules/employees/duty";

export type ActionResult = { ok: true } | { ok: false; error: string };

/** The person's translator over the whole catalog, loosely typed for keys carried by the errors (as invoices/actions.ts). */
const translator = async () => (await getTranslations()) as unknown as Translate;

/** A refusal in the person's language by its key; anything internal as "Something went wrong." (L2 area 6, Task 4). */
const fail = async (error: unknown): Promise<{ ok: false; error: string }> => {
  const t = await translator();
  return { ok: false, error: userMessage(error, t("orders.errors.somethingWrong"), t) };
};

export interface StaffMemberPayload {
  name: string;
  phone: string;
  defaultDuty: string;
  notes: string;
  isActive: boolean;
}

function toInput(p: StaffMemberPayload) {
  if (!isAnyStaffDuty(p.defaultDuty)) throw new ValidationError("Choose a duty.", { key: "staffing.errors.chooseDuty" });
  return { name: p.name, phone: p.phone, defaultDuty: p.defaultDuty, notes: p.notes, isActive: p.isActive };
}

export async function createStaffMemberAction(payload: StaffMemberPayload): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["create"] }, organizationId);
  try {
    await createStaffMember(organizationId, toInput(payload), session.user.id);
  } catch (error) {
    return await fail(error);
  }
  revalidatePath("/staff");
  return { ok: true };
}

export async function updateStaffMemberAction(id: string, payload: StaffMemberPayload): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  try {
    await updateStaffMember(organizationId, id, toInput(payload), session.user.id);
  } catch (error) {
    return await fail(error);
  }
  revalidatePath("/staff");
  return { ok: true };
}

export async function deleteStaffMemberAction(id: string): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["delete"] }, organizationId);
  try {
    await deleteStaffMember(organizationId, id, session.user.id);
  } catch (error) {
    return await fail(error);
  }
  revalidatePath("/staff");
  return { ok: true };
}
