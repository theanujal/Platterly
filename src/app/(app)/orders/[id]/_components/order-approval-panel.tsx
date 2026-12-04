"use client";

import { useState } from "react";
import Link from "next/link";
import { ShoppingBasket } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MENU_SELECTION_STATUS_TONE } from "@/modules/orders/order-status";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";

interface OrderApprovalPanelProps {
  /** Null when no menu selection exists for this order yet. */
  approval: {
    menuSelectionId: string;
    status: MenuSelectionStatus;
    currentVersion: number;
    venueDetailsSubmittedAt: Date | null;
    versions: { versionNumber: number; status: MenuSelectionStatus; note: string | null; sentAt: Date | null; supersededAt: Date | null }[];
  } | null;
  /** Same permission as the approval actions (`menus: approve`). */
  canManage: boolean;
  /** The order's own Menu Approval tab, where the approval lives (it also starts one for an order that has none). */
  tabHref: string;
}

const fmt = (d: Date, locale: Locale) => new Date(d).toLocaleString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * The Order page's read-only view of the menu approval: the latest two versions
 * and their status. Sending, recalling and reviewing all happen on the order's
 * Menu Approval tab, so the only control here is a link to it.
 */
export function OrderApprovalPanel({ approval, canManage, tabHref }: OrderApprovalPanelProps) {
  const tMenu = useTranslations("menuApprovalStatus");
  const t = useTranslations("orders.approvalPanel");
  const locale = useLocale() as Locale;
  const [historyOpen, setHistoryOpen] = useState(false);

  const status = approval?.status ?? null;
  // A version's own status is frozen at the moment it was sent. The current version shows the menu's live status
  // (customer approved, sent to the kitchen...), the same as the Menu Approval tab and the banner above.
  const statusOf = (v: { versionNumber: number; status: MenuSelectionStatus }) => (status && v.versionNumber === approval?.currentVersion ? status : v.status);
  // Latest two versions; before the first send, one placeholder step so the card looks the same from the start.
  const sentVersions = approval?.versions ?? [];
  const steps =
    sentVersions.length > 0
      ? sentVersions.slice(0, 2).map((v, i) => ({
          versionNumber: v.versionNumber,
          sentAt: v.sentAt,
          note: v.note,
          badge:
            i === 0 && v.supersededAt
              ? { variant: "neutral" as const, label: t("replaced") }
              : { variant: MENU_SELECTION_STATUS_TONE[statusOf(v)], label: tMenu(statusOf(v)) },
        }))
      : [
          {
            versionNumber: approval?.currentVersion ?? 1,
            sentAt: null,
            note: null,
            badge: status
              ? { variant: MENU_SELECTION_STATUS_TONE[status], label: tMenu(status) }
              : { variant: "neutral" as const, label: t("notSent") },
          },
        ];
  // An order with an approval always links to its tab; one without links there only for someone who can start it.
  const showLink = approval ? true : canManage;

  return (
    <Card className="gap-4 px-5 [--card-spacing:--spacing(5)]" data-testid="order-approval-panel">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ShoppingBasket className="size-5" />
        </span>
        <h2 className="min-w-0 flex-1 text-base font-semibold">{t("title")}</h2>
        {sentVersions.length > 0 && (
          <Button type="button" variant="link" size="sm" className="px-0 text-info" onClick={() => setHistoryOpen(true)}>
            {t("viewHistory")}
          </Button>
        )}
      </div>

      <ol className="flex flex-col" aria-label={t("versionHistory")}>
        {steps.map((step, index) => {
          const isLatest = index === 0;
          const isLast = index === steps.length - 1;
          return (
            <li key={step.versionNumber} className="flex gap-3 text-sm" data-testid="menu-version-summary">
              {/* Dot and the line down to the next step */}
              <div className="flex flex-col items-center pt-1.5">
                <span className={`size-3 shrink-0 rounded-full ${isLatest ? "bg-primary" : "bg-primary/60"}`} />
                {!isLast && <span className="my-1 w-0.5 flex-1 bg-border" />}
              </div>
              <div className={`flex min-w-0 flex-1 flex-col gap-0.5 ${isLast ? "" : "pb-4"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{t("version", { number: step.versionNumber })}</span>
                  {isLatest && <Badge variant={step.badge.variant}>{step.badge.label}</Badge>}
                </div>
                <span className="text-muted-foreground">{step.sentAt ? t("sentOn", { when: fmt(step.sentAt, locale) }) : t("notSentYet")}</span>
                {step.note && <span className="text-xs text-muted-foreground">{step.note}</span>}
              </div>
            </li>
          );
        })}
      </ol>

      {(status === "CUSTOMER_APPROVED" || status === "FINAL_LOCKED") && (
        <p className="flex flex-wrap items-center gap-2 text-sm" data-testid="venue-details-status">
          <span className="font-medium">{t("venueDetails")}</span>
          {approval?.venueDetailsSubmittedAt ? <Badge variant="success">{t("received", { when: fmt(approval.venueDetailsSubmittedAt, locale) })}</Badge> : <Badge variant="warning">{t("waitingForCustomer")}</Badge>}
        </p>
      )}

      {showLink && (
        <Button size="md" variant="outline" className="w-fit" render={<Link href={tabHref} />} nativeButton={false}>
          {tabHref ? t("openTab") : t("openInMenuApprovals")}
        </Button>
      )}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("versionHistory")}</DialogTitle>
            <DialogDescription>
              {t("versionHistoryHelp")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto">
            {(approval?.versions ?? []).map((version) => {
              const isCurrent = version.versionNumber === approval?.currentVersion;
              return (
                <div key={version.versionNumber} className="flex flex-col gap-1.5 rounded-lg border border-border p-3" data-testid="menu-version-row">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      {t("version", { number: version.versionNumber })}
                      {isCurrent && <span className="ml-2 text-xs font-normal text-muted-foreground">{t("current")}</span>}
                    </span>
                    {version.supersededAt ? (
                      <Badge variant="neutral">{t("replaced")}</Badge>
                    ) : (
                      <Badge variant={MENU_SELECTION_STATUS_TONE[statusOf(version)]}>{tMenu(statusOf(version))}</Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {version.sentAt ? t("sent", { when: fmt(version.sentAt, locale) }) : t("notSent")}
                    {version.supersededAt ? t("replacedOn", { when: fmt(version.supersededAt, locale) }) : ""}
                  </p>
                  {version.note && <p className="text-sm">{version.note}</p>}
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
