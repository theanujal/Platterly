import "server-only";
import { headers as nextHeaders } from "next/headers";
import { redirect, forbidden } from "next/navigation";
import { auth } from "./auth";
import { prisma } from "@/lib/db";
import { provisionTenantForNewUser } from "@/modules/tenants/auto-provision";
import { PLATFORM_PROVIDER_ID } from "@/lib/platform/config";
import { isLocked } from "@/modules/ops-link/entitlements";
import type { statement } from "./permissions";
import { roleAllows, sensitiveKeysFor } from "@/modules/roles/role-grants";
import type { SensitiveKey } from "./role-matrix";


/**
 * Tenant-isolation + auth core (Chunk 1 Group 1.3, PRD §54). Deliberately a
 * plain server-side helper called at the top of protected Server
 * Components/route handlers — NOT global Next.js Edge middleware. Better
 * Auth's Prisma adapter needs the Node.js runtime, and Edge middleware runs
 * on the Edge runtime by default, so keeping tenant/permission checks here
 * avoids that conflict entirely.
 */
export async function requireSession() {
  const requestHeaders = await nextHeaders();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    // No session (never signed in, or it expired): send the visitor to the sign-in page of the
    // host they are on, instead of throwing a 500.
    redirect("/");
  }
  return session;
}

/**
 * Requires an authenticated session scoped to a specific organization
 * (tenant). Rejects cross-tenant access even for an authenticated user who
 * simply isn't a member of the requested organization — the actual
 * membership check happens inside Better Auth's own adapter query, so a
 * mismatched organizationId can never leak another tenant's data.
 */
export async function requireOrg(organizationId: string) {
  const session = await requireSession();
  if (session.session.activeOrganizationId !== organizationId) {
    forbidden();
  }
  const membership = await prisma.member.findFirst({
    where: { userId: session.user.id, organizationId },
    select: { disabledAt: true },
  });
  // No row at all means they were removed from the team: as locked out as a disabled teammate.
  if (!membership || membership.disabledAt) {
    forbidden();
  }
  return session;
}

/**
 * Session scoped to the caller's own organization, resolving/setting
 * `activeOrganizationId` from their `Member` row when a fresh sign-in
 * hasn't populated it yet (Better Auth doesn't auto-restore this itself).
 * Every caterer-facing route (`/kitchenlogin`, `/kitchenlogin/onboarding`,
 * `/dashboard`, `/settings`) goes through this instead of duplicating the
 * lookup.
 *
 * The `provisionTenantForNewUser` call is a defensive self-heal, not the
 * primary path: an Organization is normally created via the
 * `databaseHooks.user.create.after` hook at signup (see
 * `auto-provision.ts`), so a membership should always already exist. This
 * only fires if that hook ever failed to run atomically with user creation.
 *
 * Chunk 20: unless `allowLocked`, a kitchen with an ended trial / paid period is redirected to `/subscribe`.
 *
 * #154: unless `allowSuspended`, a business that Ops or the Platform set to SUSPENDED or DEACTIVATED is redirected to
 * `/business-suspended`. The plan-ended screen and the billing door pass it too, so a suspended owner can still renew (Sharath, 2026-12-11).
 *
 * Chunk 5 Group 5.2 — two additions on top of the above:
 *  - `provisionTenantForNewUser` now returns `{ organizationId: null }` for
 *    a user with a pending team invitation (see that function's own
 *    comment). When that happens here, there is genuinely no org to fall
 *    back to yet — redirect to the invitation's own accept page rather than
 *    throwing, since this is an expected state, not an error.
 *  - Once an organization IS resolved (either branch), reject with
 *    `forbidden()` (the 403 page) if the caller's own `Member.disabledAt` is set. This
 *    is the single enforcement point for "a disabled teammate is locked out
 *    of every caterer-facing route," not a check scattered per-page.
 */
export async function requireActiveOrganization(options: { allowLocked?: boolean; allowSuspended?: boolean } = {}) {
  const session = await requireSession();
  let organizationId = session.session.activeOrganizationId;
  let membership: { organizationId: string; disabledAt: Date | null; organization?: { status: string } | null } | null = null;
  const select = { organizationId: true, disabledAt: true, organization: { select: { status: true } } } as const;

  if (organizationId) {
    membership = await prisma.member.findFirst({
      where: { userId: session.user.id, organizationId },
      select,
    });
  } else {
    membership = await prisma.member.findFirst({
      where: { userId: session.user.id },
      select,
    });
    if (!membership) {
      const provisioned = await provisionTenantForNewUser(session.user.id);
      if (!provisioned.organizationId) {
        const pendingInvitation = await prisma.invitation.findFirst({
          where: { email: session.user.email, status: "pending", expiresAt: { gt: new Date() } },
          orderBy: { createdAt: "desc" },
        });
        if (pendingInvitation) {
          redirect(`/invitations/${pendingInvitation.id}/accept`);
        }
        // A person who signed in centrally may be waiting for the business the Account made for them to reach Caterly: that page joins it as soon as it has arrived.
        const central = await prisma.account.findFirst({ where: { userId: session.user.id, providerId: PLATFORM_PROVIDER_ID }, select: { id: true } });
        if (central) redirect("/kitchenlogin/setting-up");
        forbidden();
      }
      membership = await prisma.member.findFirstOrThrow({
        where: { organizationId: provisioned.organizationId },
        select,
      });
    }
    await auth.api.setActiveOrganization({
      body: { organizationId: membership.organizationId },
      headers: await nextHeaders(),
    });
    organizationId = membership.organizationId;
  }

  // No row at all means they were removed from the team while this session still pointed at the kitchen.
  if (!membership || membership.disabledAt) {
    forbidden();
  }

  // #154: a suspended or closed business reaches only the notice (and, through allowSuspended, the renew screens).
  const status = membership.organization?.status;
  if (!options.allowSuspended && (status === "SUSPENDED" || status === "DEACTIVATED")) redirect("/business-suspended");

  // Chunk 20: a kitchen whose trial or paid period has run out can sign in but reach nothing except the payment
  // screen (`/plan-ended`, which passes allowLocked). This is the one place every page and Server Action goes through.
  if (!options.allowLocked) {
    if (await isLocked(organizationId)) redirect("/plan-ended");
  }

  return { session, organizationId };
}

type Statement = typeof statement;

/**
 * Deny-by-default permission check (PRD §15). Resolves against the caller's
 * *active* organization — pass `organizationId` explicitly when checking
 * permissions for an organization other than the active one.
 */
export async function requirePermission<Resource extends keyof Statement>(
  permissions: { [K in Resource]?: Statement[K][number][] },
  organizationId?: string,
) {
  const session = await requireSession();
  if (!(await sessionAllows(session, permissions, organizationId))) {
    forbidden();
  }
  return session;
}

/**
 * Same check as `requirePermission`, but returns a boolean instead of
 * throwing (AJ, 2026-09-19) — for deciding whether to *show* something
 * (e.g. a "claim your link" popup) rather than gating access to a whole
 * page/action. Use `requirePermission` when the caller has no fallback UI.
 */
export async function hasPermission<Resource extends keyof Statement>(
  permissions: { [K in Resource]?: Statement[K][number][] },
  organizationId?: string,
): Promise<boolean> {
  const session = await requireSession();
  return sessionAllows(session, permissions, organizationId);
}

/**
 * The one place a role's grants are read. The built-in grants live in permissions.ts; an owner can change the non-owner roles
 * per business (Team Management -> Manage Role Permissions), and `roleAllows` applies that saved change on top. A person with
 * no membership in the organization is denied.
 */
async function sessionAllows(
  session: { user: { id: string }; session: { activeOrganizationId?: string | null } },
  permissions: Record<string, readonly string[] | undefined>,
  organizationId?: string,
): Promise<boolean> {
  const orgId = organizationId ?? session.session.activeOrganizationId;
  if (!orgId) return false;
  const member = await prisma.member.findFirst({ where: { userId: session.user.id, organizationId: orgId }, select: { role: true } });
  if (!member) return false;
  return roleAllows(orgId, member.role, permissions);
}

/**
 * Sensitive-data access (Roles & Permissions redesign, AJ 2026-10-17): which kinds of price, cost, payment or financial figure
 * the signed-in person may see. Independent of module access: opening Orders never shows an order price. A person with no
 * membership sees nothing. Call it on the server before building any record that carries protected fields, and hand the
 * browser only what this allows.
 */
export async function sensitiveAccess(organizationId?: string): Promise<Record<SensitiveKey, boolean>> {
  const session = await requireSession();
  const orgId = organizationId ?? session.session.activeOrganizationId;
  const none = Object.fromEntries((["menuPrices", "orderPrices", "paymentDetails", "supplierCosts", "recipeCosts", "profitability", "financialReports", "commercialDocuments", "planBilling"] as const).map((k) => [k, false])) as Record<SensitiveKey, boolean>;
  if (!orgId) return none;
  const member = await prisma.member.findFirst({ where: { userId: session.user.id, organizationId: orgId }, select: { role: true, disabledAt: true } });
  if (!member || member.disabledAt) return none;
  return sensitiveKeysFor(orgId, member.role);
}

/** One sensitive key as a yes/no. */
export async function canSee(key: SensitiveKey, organizationId?: string): Promise<boolean> {
  return (await sensitiveAccess(organizationId))[key];
}

/** Refuses (the 403 page) unless the person holds the key: for pages and downloads that are nothing but that data. */
export async function requireSensitive(key: SensitiveKey, organizationId?: string) {
  if (!(await canSee(key, organizationId))) forbidden();
}
