import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { requireActiveOrganization, hasPermission } from "@/lib/auth/require-session";
import { getEntitlements } from "@/modules/ops-link/entitlements";
import { storeManageUrl } from "@/lib/platform/config";
import { SignOutButton } from "@/app/kitchenlogin/_components/sign-out-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.planEnded");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * The one page a locked kitchen can reach (a trial or paid period that has run out). Caterly does not take payment: the Business Admin renews in the
 * Platterly Store, and everyone else is told to ask them (AJ, 2026-11-14). No sidebar, only Sign out.
 */
export default async function PlanEndedPage() {
  const { organizationId } = await requireActiveOrganization({ allowLocked: true, allowSuspended: true });
  const [entitlements, canRenew] = await Promise.all([getEntitlements(organizationId), hasPermission({ tenant: ["edit"] }, organizationId)]);
  if (!entitlements.locked) redirect("/dashboard");
  const t = await getTranslations("pages.planEnded");

  return (
    <div className="relative min-h-svh bg-accent/60">
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6">
        <SignOutButton variant="outline" size="md" />
      </div>
      <main className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-4 px-6 text-center" role="status">
        <h1 className="text-3xl font-semibold tracking-tight" data-testid="plan-ended-title">
          {t(entitlements.lockReason ?? "ended")}
        </h1>
        {canRenew ? (
          <>
            <p className="text-base text-muted-foreground">{t("renewBody")}</p>
            <Button size="lg" render={<a href={storeManageUrl()} />} nativeButton={false} data-testid="renew-in-store">
              {t("renew")}
            </Button>
          </>
        ) : (
          <p className="text-base text-muted-foreground" data-testid="ask-your-admin">
            {t("askAdmin")}
          </p>
        )}
      </main>
    </div>
  );
}
