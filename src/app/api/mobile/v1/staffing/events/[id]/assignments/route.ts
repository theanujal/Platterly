import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { pickPerson } from "@/modules/employees/pick";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** `{ person: { staffMemberId } | { memberId }, duty }` picks a person, through the same shared change as the web's Staffing card. A clash comes back in `bookings`. */
export const POST = mobileRoute(async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  const body = (await request.json().catch(() => null)) as { person?: unknown; duty?: unknown } | null;
  const result = await pickPerson(organizationId, session.user.id, id, { person: body?.person, duty: body?.duty });
  if (!result.ok) return mobileError(422, "refused", result.error);
  return Response.json({ assignmentId: result.assignmentId, bookings: result.bookings }, { headers: { "cache-control": "no-store" } });
});
