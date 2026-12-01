import "server-only";
import { userMessage } from "@/lib/errors";
import { assertMenuSelectionAtMyLocation } from "@/modules/locations/active-location";
import { InvalidMenuSelectionTransitionError, setKitchenProductionStatus } from "@/modules/menu-approvals/menu-approval";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";

const STAGES: readonly KitchenProductionStatus[] = ["PENDING", "IN_PREPARATION", "READY", "DELIVERED", "CANCELLED"];

export type StageResult = { ok: true; stage: KitchenProductionStatus } | { ok: false; code: "invalid_stage" | "stage_locked" | "failed"; error: string };

/**
 * One kitchen stage change, shared by the web's stage buttons (`kitchen-dashboard/actions.ts`) and the app (`/api/mobile/v1/kitchen/[id]/status`),
 * so both follow the same rules (mobile plan, decision 2). The caller checks `kitchen: ["updateStatus"]` first: that check stays in the web action file
 * (`roles/__tests__/kitchen-access.test.ts` pins where the kitchen permission is used). A location the person is held away from is a 404 (thrown).
 */
export async function updateKitchenStage(organizationId: string, userId: string, id: string, status: unknown): Promise<StageResult> {
  if (typeof status !== "string" || !STAGES.includes(status as KitchenProductionStatus)) return { ok: false, code: "invalid_stage", error: "Pick a kitchen stage." };
  await assertMenuSelectionAtMyLocation(organizationId, userId, id);
  try {
    await setKitchenProductionStatus(organizationId, id, status as KitchenProductionStatus, userId);
  } catch (error) {
    if (error instanceof InvalidMenuSelectionTransitionError) return { ok: false, code: "stage_locked", error: "This menu selection's kitchen stage can no longer be changed." };
    return { ok: false, code: "failed", error: userMessage(error, "Something went wrong.") };
  }
  return { ok: true, stage: status as KitchenProductionStatus };
}
