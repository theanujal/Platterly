import { prisma } from "@/lib/db";
import { hasPermission, requireActiveOrganization } from "@/lib/auth/require-session";
import { isLocked } from "@/modules/ops-link/entitlements";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listLocations } from "@/modules/locations/locations";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";
import { getTenantTimeZone } from "@/lib/settings/timezone";

export const dynamic = "force-dynamic";

/**
 * The signed-in person, their business, their role and location (the owner's pick arrives as the x-caterly-location header, checked by
 * getActiveLocation): the app's first call after sign-in and on every start. A business whose plan has ended answers
 * 403 organization_locked, worded by role (plan, Phase 1 step 3): plain text, never a link to a payment page (plan decision 7).
 */
export const GET = mobileRoute(async () => {
  const { session, organizationId } = await requireActiveOrganization({ allowLocked: true });
  const [organization, member, user] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { id: true, name: true, countryCode: true, currency: true } }),
    prisma.member.findFirstOrThrow({ where: { organizationId, userId: session.user.id }, select: { role: true } }),
    prisma.user.findUniqueOrThrow({ where: { id: session.user.id }, select: { locale: true } }),
  ]);
  if (await isLocked(organizationId)) {
    return mobileError(403, "organization_locked", member.role === "owner" ? "Manage your business account on the Caterly web dashboard." : "This business's plan has ended. Ask your Admin.");
  }
  const [active, orders, kitchen, staffing, team, stock, finance, reports, timeZone] = await Promise.all([
    getActiveLocation(organizationId, session.user.id),
    hasPermission({ orders: ["view"] }, organizationId),
    hasPermission({ kitchen: ["view"] }, organizationId),
    hasPermission({ staffing: ["view"] }, organizationId),
    hasPermission({ users: ["view"] }, organizationId),
    hasPermission({ inventory: ["view"] }, organizationId),
    hasPermission({ expenses: ["view"] }, organizationId),
    hasPermission({ reports: ["view"] }, organizationId),
    getTenantTimeZone(organizationId),
  ]);
  const options = active.enabled ? (await listLocations(organizationId)).map(({ id, name }) => ({ id, name })) : [];
  return Response.json(
    { user: { id: session.user.id, name: session.user.name, email: session.user.email, locale: user.locale }, organization, role: member.role, location: { ...active, options }, can: { orders, kitchen, staffing, team, stock, finance, reports }, timeZone },
    { headers: { "cache-control": "no-store" } },
  );
});
