import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { assertEventAtMyLocationById } from "@/modules/locations/active-location";
import { listEventAssignments } from "@/modules/employees/assignment";
import { getStaffCounts } from "@/modules/employees/staff-counts";
import { STAFF_DUTIES } from "@/modules/employees/duty";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** One order's staffing (#136), as the web's Staffing card shows it: the Event Manager, and per duty the planned number and the people picked. */
export const GET = mobileRoute(async (_request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const { session, organizationId } = await requireActiveOrganization();
  await requirePermission({ staffing: ["view"] }, organizationId);
  const event = await prisma.event.findFirst({ where: { id, organizationId }, select: { id: true, orderId: true, eventManagerName: true, order: { select: { orderNumber: true } }, customer: { select: { name: true } } } });
  if (!event) notFound();
  await assertEventAtMyLocationById(organizationId, session.user.id, id);
  const [counts, picks, edit] = await Promise.all([getStaffCounts(organizationId, id), listEventAssignments(organizationId, id), hasPermission({ staffing: ["edit"] }, organizationId)]);
  return Response.json(
    {
      id: event.id,
      orderId: event.orderId,
      orderNumber: event.order?.orderNumber ?? null,
      customerName: event.customer.name,
      eventManager: event.eventManagerName,
      can: { edit },
      duties: STAFF_DUTIES.map((duty) => ({ duty, planned: counts[duty] ?? 0, picks: picks.filter((p) => p.duty === duty).map((p) => ({ id: p.id, name: p.name, hasLogin: p.hasLogin })) })),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
