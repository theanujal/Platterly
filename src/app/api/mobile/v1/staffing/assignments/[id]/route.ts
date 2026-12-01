import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { unpickPerson } from "@/modules/employees/pick";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** Takes a pick off the order, through the same shared change as the web's remove button. */
export const DELETE = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  const result = await unpickPerson(organizationId, session.user.id, id);
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({}, { headers: { "cache-control": "no-store" } });
});
