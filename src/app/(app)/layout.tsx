import { cookies } from "next/headers";
import { Suspense } from "react";
import { requireActiveOrganization, hasPermission, canSee, sensitiveAccess } from "@/lib/auth/require-session";
import { prisma } from "@/lib/db";
import { getActiveNotice } from "@/modules/subscriptions/platform-notice";
import { getCurrentSubscription } from "@/modules/subscriptions/subscription";
import { opsBillingOn } from "@/modules/ops-link/config";
import { getPlanUsage } from "@/modules/subscriptions/usage";
import { getEntitlements } from "@/modules/ops-link/entitlements";
import { TRIAL_DURATION_DAYS } from "@/modules/subscriptions/trial-plan";
import { SidebarProvider, SidebarInset, SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import { AppSidebar } from "@/components/app-shell/app-sidebar";
import { NAV_PERMISSIONS, withoutSupersededEntries } from "@/components/app-shell/nav-permissions";
import { Toaster } from "@/components/ui/toaster";
import { SensitiveAccessProvider } from "@/components/sensitive-access";
import { MoneyProvider } from "@/lib/money/use-money";
import { kitchenMoney } from "@platterly/contract/money";
import { UnitsProvider } from "@/lib/units/use-units";
import { kitchenUnits } from "@platterly/contract/units";
import { AllergensProvider } from "@/lib/allergens/use-allergens";
import { allergensOn } from "@/modules/allergens/settings";
import { countryOf } from "@platterly/contract";
import { UserMenu } from "@/components/app-shell/user-menu";
import { getLocale, getTranslations } from "next-intl/server";
import { intlLocale } from "@/lib/format/locale";
import { allowedLocales } from "@platterly/messages";
import { platformAccountOrigin, platformAuthOrigin, platformStoreOrigin } from "@/lib/platform/config";
import { NotificationBell } from "@/components/app-shell/notification-bell";
import { notificationLine } from "../../../packages/messages/notification-line";
import { getInbox } from "@/modules/notifications/inbox";
import { getPushState, vapidPublicKey } from "@/modules/notifications/push";
import { PushPrompt } from "@/components/push/push-prompt";
import { markAllNotificationsReadAction, markNotificationReadAction } from "./actions";
import { LocationSwitcher } from "@/components/app-shell/location-switcher";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listLocations } from "@/modules/locations/locations";
import { CountryProvider } from "@/lib/country/use-country";
import { GlobalSearch } from "@/components/app-shell/global-search";
import { NavigationProgress } from "@/components/app-shell/navigation-progress";

function daysUntil(date: Date): number {
  return Math.max(0, Math.ceil((date.getTime() - Date.now()) / 86400000));
}

// Shared shell for every caterer-facing, signed-in page (Dashboard, Menu
// Catalog, Settings) — a collapsible left sidebar (AJ's explicit request,
// 2026-09-14) replacing the previous pattern of each top-level route having
// no shared chrome at all. A Next.js route group ((app)) so the URLs
// (/dashboard, /menu-catalog, /settings) are unchanged — this only changes
// where the files live and what wraps them. Each page underneath still
// calls its own requireActiveOrganization()/requirePermission() checks;
// this layout's own call is for the header/org name, not a replacement for
// those per-page gates (defense in depth, same convention Settings' and
// Menu Catalog's own layouts already used before this change).
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { session, organizationId } = await requireActiveOrganization();
  const sensitive = await sensitiveAccess(organizationId);
  const [organization, subscription, inbox, push] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true, logo: true, countryCode: true, currency: true, measurementSystem: true },
    }),
    getCurrentSubscription(organizationId),
    getInbox(organizationId, session.user.id),
    getPushState(session.user.id),
  ]);

  const allergens = (await allergensOn(organizationId)) ? countryOf(organization.countryCode).allergens : null;
  const activeLocation = await getActiveLocation(organizationId, session.user.id);
  const switcherLocations = activeLocation.canSwitch ? await listLocations(organizationId) : [];

  // Links the role can't open are left out of the sidebar. Each page still enforces its own permission.
  const navHrefs = Object.keys(NAV_PERMISSIONS);
  const navAllowed = await Promise.all(navHrefs.map((href) => hasPermission(NAV_PERMISSIONS[href], organizationId)));
  const allowedHrefs = withoutSupersededEntries(navHrefs.filter((_, index) => navAllowed[index]));

  const cookieStore = await cookies();
  const sidebarState = cookieStore.get("sidebar_state")?.value;
  const defaultOpen = sidebarState !== "false";

  // With OPS_BILLING on the trial's dates come from the entitlement snapshot (ops owns the subscription); otherwise from the plan rows.
  const entitlements = await getEntitlements(organizationId);
  const ops = opsBillingOn() ? entitlements : null;
  const trial = ops
    ? ops.status === "TRIALING" && !ops.locked
      ? { trialDaysLeft: ops.trialEndsAt ? daysUntil(ops.trialEndsAt) : null, trialTotalDays: TRIAL_DURATION_DAYS }
      : null
    : subscription?.status === "TRIALING"
      ? { trialDaysLeft: subscription.trialEndsAt ? daysUntil(subscription.trialEndsAt) : null, trialTotalDays: subscription.subscriptionPlan.trialDurationDays }
      : null;
  // The Old Admin (handed the Admin role over) has no plan or billing: the sidebar's trial, upgrade, grace and renewal cards are for the Admin.
  const noPlanCards = (await prisma.member.findFirst({ where: { userId: session.user.id, organizationId }, select: { role: true } }))?.role === "oldAdmin";
  const notice = noPlanCards ? null : await getActiveNotice(organizationId);
  // A paid plan's period ended and the 7-day payment grace is running: warn with the day it ends (AJ, 2026-10-12).
  const graceEndsAt = entitlements.graceEndsAt ?? null;
  const locale = await getLocale();
  const fmt = (d: Date) => d.toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
  const grace = graceEndsAt ? { daysLeft: daysUntil(graceEndsAt), endsOn: fmt(graceEndsAt) } : null;
  // Yearly is paid once: in its last 30 days the sidebar reminds the owner (auto-pay design, 2026-10-23).
  const periodEnd = entitlements.currentPeriodEnd;
  const renewal = !grace && entitlements.interval === "ANNUAL" && periodEnd && daysUntil(periodEnd) <= 30 ? { endsOn: fmt(periodEnd) } : null;

  // Billing (Caterly's read-only Subscription page) is for roles with "Billing and Plan"; the Store is the Business Admin's alone (AJ, 2026-11-15).
  const [showBilling, isAdmin] = await Promise.all([canSee("planBilling", organizationId), hasPermission({ tenant: ["edit"] }, organizationId)]);

  const usage = showBilling ? await getPlanUsage(organizationId, entitlements) : [];
  const t = await getTranslations("shell.userMenu");
  const tAll = await getTranslations();
  const drawerPlan = showBilling && entitlements.planName
    ? {
        name: entitlements.planName,
        status: entitlements.status,
        detail:
          entitlements.status === "TRIALING" && entitlements.trialEndsAt
            ? t("trialEnds", { date: fmt(entitlements.trialEndsAt) })
            : entitlements.currentPeriodEnd
              ? t("periodEnds", { date: fmt(entitlements.currentPeriodEnd) })
              : t("active"),
      }
    : null;

  const fullName = `${session.user.firstName ?? ""} ${session.user.lastName ?? ""}`.trim() || session.user.name;
  const initials =
    ((session.user.firstName?.[0] ?? session.user.name[0] ?? "") + (session.user.lastName?.[0] ?? "")).toUpperCase() || "U";

  return (
    <SensitiveAccessProvider flags={sensitive}>
    <CountryProvider value={organization.countryCode}>
    <MoneyProvider value={kitchenMoney(organization)}>
    <UnitsProvider value={kitchenUnits(organization)}>
    <AllergensProvider value={allergens}>
    <SidebarProvider defaultOpen={defaultOpen}>
      <Suspense><NavigationProgress /></Suspense>
      <AppSidebar organizationName={organization.name} trial={noPlanCards ? null : trial} notice={notice} grace={noPlanCards ? null : grace} renewal={noPlanCards ? null : renewal} allowedHrefs={allowedHrefs} logoSrc={`${platformAuthOrigin()}/api/product-logo/caterly`} />
      <SidebarInset>
        <header className="sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-background/95 px-4 backdrop-blur-sm">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-4" />
          <div className="flex min-w-0 flex-1 justify-center px-2 sm:justify-start">
            {allowedHrefs.includes("/orders") && <GlobalSearch />}
          </div>
          <div className="ml-auto flex items-center gap-1">
            {/* Nothing to choose with one location; it stays while one is picked, so the owner can always go back to all. */}
            {(switcherLocations.length > 1 || (activeLocation.canSwitch && activeLocation.locationId)) && <LocationSwitcher locations={switcherLocations.map((l) => ({ id: l.id, name: l.name }))} activeId={activeLocation.locationId} />}
            <NotificationBell onRead={markNotificationReadAction} onReadAll={markAllNotificationsReadAction} unread={inbox.unread} items={inbox.items.map(({ textKey, textParams, ...item }) => ({ ...item, ...notificationLine(tAll as unknown as Parameters<typeof notificationLine>[0], locale, { ...item, textKey, textParams }), createdAt: item.createdAt.toISOString() }))} />
            <UserMenu fullName={fullName} email={session.user.email} initials={initials} image={session.user.image ?? null} canOpenSettings={allowedHrefs.includes("/settings")} accountUrl={`${platformAccountOrigin()}/profile`} showBilling={showBilling} storeUrl={isAdmin ? platformStoreOrigin() : null} businessName={organization.name} logo={organization.logo} isAdmin={isAdmin} plan={drawerPlan} usage={usage} locale={locale} locales={allowedLocales(process.env.NODE_ENV === "production")} />
          </div>
        </header>
        <div className="flex flex-1 flex-col">{children}</div>
        <Toaster />
        <PushPrompt
          show={push.showPrompt}
          vapidPublicKey={vapidPublicKey()}
          settingsHref="/settings/communication/push-notifications"
        />
      </SidebarInset>
    </SidebarProvider>
    </AllergensProvider>
    </UnitsProvider>
    </MoneyProvider>
    </CountryProvider>
    </SensitiveAccessProvider>
  );
}
