import { prisma } from "@/lib/db";
import { requireActiveOrganization } from "@/lib/auth/require-session";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { todayStartInZone } from "@/lib/time/timezone";
import { getActiveLocation } from "@/modules/locations/active-location";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** "My events" (#136): the orders the signed-in team member is picked for, from today on, not Cancelled. Every role: it is their own schedule. */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization();
  const [member, timeZone, active] = await Promise.all([
    prisma.member.findFirstOrThrow({ where: { organizationId, userId: session.user.id }, select: { id: true } }),
    getTenantTimeZone(organizationId),
    getActiveLocation(organizationId, session.user.id),
  ]);
  const rows = await prisma.staffAssignment.findMany({
    where: { organizationId, memberId: member.id, event: { endDate: { gte: todayStartInZone(new Date(), timeZone) }, OR: [{ orderId: null }, { order: { status: { not: "CANCELLED" } } }] } },
    orderBy: { event: { startDate: "asc" } },
    select: {
      duty: true,
      event: {
        select: {
          id: true,
          orderId: true,
          startDate: true,
          endDate: true,
          venue: true,
          customer: { select: { name: true } },
          assignedKitchen: { select: { name: true } },
          order: { select: { orderNumber: true, mealPlanEntries: { select: { date: true, mealType: true }, orderBy: [{ date: "asc" }] } } },
        },
      },
    },
  });
  const events = rows.map(({ duty, event: e }) => ({
    eventId: e.id,
    orderId: e.orderId,
    orderNumber: e.order?.orderNumber ?? null,
    customerName: e.customer.name,
    startDate: e.startDate.toISOString(),
    endDate: e.endDate.toISOString(),
    meals: (e.order?.mealPlanEntries ?? []).map((m) => ({ date: m.date.toISOString().slice(0, 10), mealType: m.mealType })),
    duty,
    venue: e.venue,
    ...(active.enabled ? { location: e.assignedKitchen?.name ?? null } : {}),
  }));
  return Response.json({ events }, { headers: { "cache-control": "no-store" } });
});
