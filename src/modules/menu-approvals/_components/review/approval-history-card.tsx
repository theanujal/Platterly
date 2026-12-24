"use client";

import { Eye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MENU_SELECTION_STATUS_TONE } from "@/modules/orders/order-status";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "./approval-format";
import { useMoney } from "@/lib/money/use-money";
import type { VersionView } from "./types";

/**
 * Every menu version sent to the customer, newest first, each opening in the planner. Lives in the Approval Status card's "View approval
 * history" dialog (it was the sidebar's Menu History card); `onOpened` closes that dialog once a version is opened.
 */
export function ApprovalVersionRows({
  versions,
  currentVersion,
  status,
  onOpenVersion,
  onOpened,
  showPrices = true,
}: {
  showPrices?: boolean;
  versions: VersionView[];
  currentVersion: number;
  status: MenuSelectionStatus;
  onOpenVersion: (versionNumber: number) => void;
  onOpened: () => void;
}) {
  const t = useTranslations("menuApprovalReview.history");
  const tStatus = useTranslations("menuApprovalStatus");
  const locale = useLocale() as Locale;
  const { money } = useMoney();
  return (
    <div className="flex flex-col gap-2" data-testid="menu-history-card">
      <span className="text-sm font-medium">{t("title")}</span>
      {versions.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("notSent", { number: currentVersion })}</p>
      ) : (
        versions.map((version) => (
          <div key={version.versionNumber} className="flex flex-col gap-1.5 rounded-lg border border-border p-3 text-sm" data-testid="menu-version-row">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-medium">
                {t("version", { number: version.versionNumber })}
                {version.versionNumber === currentVersion && <span className="text-xs font-normal text-muted-foreground">{t("current")}</span>}
              </span>
              {version.superseded ? <Badge variant="neutral">{t("replaced")}</Badge> : <Badge variant={MENU_SELECTION_STATUS_TONE[status]} className="max-w-full whitespace-normal">{tStatus(status)}</Badge>}
            </div>
            <p className="text-xs text-muted-foreground">
              {t("sent", { date: formatDateTime(version.sentAt ?? version.createdAt, locale) })}
              {version.snapshot && showPrices ? ` · ${money(version.snapshot.total)}` : ""}
            </p>
            <Button
              type="button"
              variant="outline"
              size="md"
              className="w-fit"
              onClick={() => {
                onOpenVersion(version.versionNumber);
                onOpened();
              }}
            >
              <Eye data-icon="inline-start" />
              {t("view")}
            </Button>
          </div>
        ))
      )}
    </div>
  );
}
