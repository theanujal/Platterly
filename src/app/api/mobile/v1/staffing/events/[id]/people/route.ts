import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { assertEventAtMyLocationById } from "@/modules/locations/active-location";
import { listPickablePeople } from "@/modules/employees/availability";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** Who can still be picked for the order (#136): saved staff and team members, each free or booked on another order at the same date and meal. */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["edit"] }, organizationId);
  if ((await prisma.event.count({ where: { id, organizationId } })) === 0) notFound();
  await assertEventAtMyLocationById(organizationId, session.user.id, id);
  return Response.json({ people: await listPickablePeople(organizationId, id) }, { headers: { "cache-control": "no-store" } });
});
