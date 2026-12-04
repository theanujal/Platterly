"use server";

import { revalidatePath } from "next/cache";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { updateKitchenStage } from "@/modules/kitchen/stage";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";
import { getTranslations } from "next-intl/server";

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function setKitchenProductionStatusAction(id: string, status: KitchenProductionStatus): Promise<ActionResult> {
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ kitchen: ["updateStatus"] }, organizationId);
  const result = await updateKitchenStage(organizationId, session.user.id, id, status);
  if (!result.ok) {
    // The module's English text stays for the mobile API; the web answers in the person's language by code.
    const t = await getTranslations("kitchenDashboard.errors");
    if (result.code === "invalid_stage") return { ok: false, error: t("invalidStage") };
    if (result.code === "stage_locked") return { ok: false, error: t("stageLocked") };
    return { ok: false, error: result.error === "Something went wrong." ? t("somethingWrong") : result.error };
  }
  revalidatePath("/kitchen-dashboard");
  return { ok: true };
}
