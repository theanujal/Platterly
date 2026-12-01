import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { updateKitchenStage } from "@/modules/kitchen/stage";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** `{ status }` moves a locked menu's kitchen stage, through the same shared change as the web's stage buttons. Errors are worded for the screen. */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ kitchen: ["updateStatus"] }, organizationId);
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  const result = await updateKitchenStage(organizationId, session.user.id, id, body?.status);
  if (!result.ok) return mobileError(result.code === "stage_locked" ? 409 : 422, result.code, result.error);
  return Response.json({ stage: result.stage }, { headers: { "cache-control": "no-store" } });
});
