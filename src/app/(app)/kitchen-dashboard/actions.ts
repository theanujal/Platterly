"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { updateKitchenStage } from "@/modules/kitchen/stage";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function setKitchenProductionStatusAction(id: string, status: KitchenProductionStatus): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ kitchen: ["updateStatus"] }, organizationId);
  const result = await updateKitchenStage(organizationId, session.user.id, id, status);
  if (!result.ok) return { ok: false, error: result.error };
  revalidatePath("/kitchen-dashboard");
  return { ok: true };
}
