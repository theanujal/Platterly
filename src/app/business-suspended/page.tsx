import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { requireActiveOrganization, hasPermission } from "@/lib/auth/require-session";
import { prisma } from "@/lib/db";
import { storeManageUrl } from "@/lib/platform/config";
import { SignOutButton } from "@/app/kitchenlogin/_components/sign-out-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("businessSuspended");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

/**
 * #154: the one page a business that Ops or the Platform suspended (SUSPENDED) or closed (DEACTIVATED) can reach. Suspended: the
 * Business Admin can still open the Platterly Store to renew (Sharath, 2026-12-11). Closed: no way back from here. No sidebar, only Sign out.
 */
export default async function BusinessSuspendedPage() {
  const { organizationId } = await requireActiveOrganization({ allowLocked: true, allowSuspended: true });
  const [organization, canRenew] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { status: true } }),
    hasPermission({ tenant: ["edit"] }, organizationId),
  ]);
  if (organization.status === "ACTIVE") redirect("/dashboard");
  const closed = organization.status === "DEACTIVATED";
  const t = await getTranslations("businessSuspended");

  return (
    <div className="relative min-h-svh bg-accent/60">
      <div className="absolute top-4 right-4 sm:top-5 sm:right-6">
        <SignOutButton variant="outline" size="md" />
      </div>
      <main className="mx-auto flex min-h-svh max-w-lg flex-col items-center justify-center gap-4 px-6 text-center" role="status">
        <h1 className="text-3xl font-semibold tracking-tight" data-testid="business-suspended-title">
          {t(closed ? "closedTitle" : "suspendedTitle")}
        </h1>
        <p className="text-base text-muted-foreground">{t(closed ? "closedBody" : "suspendedBody")}</p>
        {!closed && canRenew ? (
          <Button size="lg" render={<a href={storeManageUrl()} />} nativeButton={false} data-testid="open-store">
            {t("openStore")}
          </Button>
        ) : null}
      </main>
    </div>
  );
}
