"use client";

import { ArrowLeft, Eye } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "./approval-format";
import type { VersionView } from "./types";

/** The "Viewing Version N — read only" bar with Compare and Back to current, plus the note for a version sent before dishes were saved by id. */
export function ApprovalVersionBar({
  viewVersion,
  shownVersion,
  versionHasDishIds,
  compareOn,
  onToggleCompare,
  onBack,
}: {
  /** The N of ?version=N (always set when this renders). */
  viewVersion: number;
  shownVersion: VersionView | null;
  versionHasDishIds: boolean;
  compareOn: boolean;
  onToggleCompare: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("menuApprovalReview.version");
  const locale = useLocale() as Locale;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
        <span className="flex items-center gap-2 font-medium text-warning">
          <Eye className="size-4" />
          {shownVersion
            ? shownVersion.sentAt
              ? t("viewingSent", { number: shownVersion.versionNumber, date: formatDateTime(shownVersion.sentAt, locale) })
              : t("viewing", { number: shownVersion.versionNumber })
            : t("notFound", { number: viewVersion })}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {shownVersion && (
            <Button type="button" variant={compareOn ? "default" : "outline"} size="md" disabled={!versionHasDishIds} aria-pressed={compareOn} onClick={onToggleCompare}>
              {compareOn ? t("hideCompare") : t("compare")}
            </Button>
          )}
          <Button type="button" variant="outline" size="md" onClick={onBack}>
            <ArrowLeft data-icon="inline-start" />
            {t("back")}
          </Button>
        </span>
      </div>
      {shownVersion && !versionHasDishIds && <p className="text-xs text-muted-foreground">{t("noDishIds")}</p>}
    </>
  );
}
