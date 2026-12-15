"use client";

import { AlertTriangle, Info } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { cn } from "cn";
import { formatQuotationDay } from "../quotation-format";

const TONE = {
  info: "border-info/30 bg-info/10 text-info",
  warning: "border-warning/30 bg-warning/10 text-warning",
  success: "border-success/30 bg-success/10 text-success",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
  neutral: "border-border bg-muted text-muted-foreground",
} as const;

/** The banner a quotation's stage gets above the menu builder, the way a menu approval gets one on the order. */
export function quotationStageBanner(
  status: QuotationStatus | undefined,
  customerMessage: string | null | undefined,
  t: ReturnType<typeof useTranslations<"quotations.notices">>,
): { tone: keyof typeof TONE; text: string } {
  switch (status) {
    case "SENT":
    case "VIEWED":
      return { tone: "warning", text: t(status) };
    case "CHANGES_REQUESTED":
      return { tone: "warning", text: t("CHANGES_REQUESTED", { hasMessage: customerMessage ? "yes" : "no", message: customerMessage ?? "" }) };
    case "ACCEPTED":
      return { tone: "success", text: t("ACCEPTED") };
    case "REJECTED":
      return { tone: "danger", text: t("REJECTED") };
    case "EXPIRED":
      return { tone: "neutral", text: t("EXPIRED") };
    default:
      return { tone: "info", text: t("build") };
  }
}

/** Every alert the menu builder shows: the stage banner, then anything in the plan that needs a look. */
export function QuotationMenuNotices({
  status,
  customerMessage,
  outsideDays,
  noDates,
  noAdults,
}: {
  status?: QuotationStatus;
  customerMessage?: string | null;
  /** Days that carry meals but fall outside the event dates. */
  outsideDays: string[];
  /** No event date is set yet, so there are no days to plan. */
  noDates: boolean;
  /** Meals are planned but no adults are entered, so the menu price is nothing. */
  noAdults: boolean;
}) {
  const t = useTranslations("quotations.notices");
  const locale = useLocale() as Locale;
  const banner = quotationStageBanner(status, customerMessage, t);
  const day = (iso: string) => formatQuotationDay(iso, locale, { day: "numeric", month: "short" });
  const alerts: string[] = [];
  if (noDates) alerts.push(t("noDates"));
  if (outsideDays.length > 0) alerts.push(t("outsideDays", { days: outsideDays.map(day).join(", ") }));
  if (noAdults) alerts.push(t("noAdults"));
  return (
    <div className="flex flex-col gap-3" data-testid="quotation-menu-notices">
      <div className={cn("flex items-start gap-2 rounded-xl border p-4 text-sm font-medium", TONE[banner.tone])} data-testid="quotation-stage-banner">
        {banner.tone === "danger" ? <AlertTriangle className="mt-0.5 size-4 shrink-0" /> : <Info className="mt-0.5 size-4 shrink-0" />}
        <span>{banner.text}</span>
      </div>
      {alerts.map((text) => (
        <div key={text} role="status" className={cn("flex items-start gap-2 rounded-xl border p-3 text-sm", TONE.warning)} data-testid="quotation-menu-alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{text}</span>
        </div>
      ))}
    </div>
  );
}
