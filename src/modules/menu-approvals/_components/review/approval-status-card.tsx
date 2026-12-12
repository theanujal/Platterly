"use client";

import { ShoppingBasket } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { StatusPanel, type StatusHistoryEntry } from "@/app/(app)/orders/_components/status-panel";
import {
  MENU_SELECTION_STATUS_ORDER,
  MENU_SELECTION_STATUS_TONE,
} from "@/modules/orders/order-status";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import { formatDateTime } from "./approval-format";
import { ApprovalVersionRows } from "./approval-history-card";
import type { ActionResult, VersionView } from "./types";

/**
 * "Approval Status": the status, the version, whether it was sent to the customer and who last changed it. "View approval history" opens a drawer with
 * the full status timeline, the hand-made change (reason required) and every menu version. The page's own Order status card is separate.
 */
export function ApprovalStatusCard({
  status,
  currentVersion,
  orderCompleted,
  canChange = true,
  history,
  versions,
  onOpenVersion,
  onChange,
  showPrices = true,
}: {
  showPrices?: boolean;
  status: MenuSelectionStatus;
  currentVersion: number;
  /** The order is completed: closed, so the status can't be changed by hand. */
  orderCompleted: boolean;
  /** The viewer may change the status by hand (they can act on the approval). */
  canChange?: boolean;
  history: StatusHistoryEntry[];
  /** Newest first. */
  versions: VersionView[];
  onOpenVersion: (versionNumber: number) => void;
  onChange: (value: string, reason: string) => Promise<ActionResult>;
}) {
  const tMenu = useTranslations("menuApprovalStatus");
  const t = useTranslations("menuApprovalReview.status");
  const locale = useLocale() as Locale;
  const lastSent = versions[0];
  return (
    <StatusPanel
      compact
      idPrefix="menu-status"
      title={t("title")}
      historyName="approval"
      icon={ShoppingBasket}
      currentLabel={tMenu(status)}
      currentTone={MENU_SELECTION_STATUS_TONE[status]}
      description={
        lastSent
          ? t("sent", { number: currentVersion, date: formatDateTime(lastSent.sentAt ?? lastSent.createdAt, locale) })
          : t("notSent", { number: currentVersion })
      }
      options={MENU_SELECTION_STATUS_ORDER.map((value) => ({ value, label: tMenu(value) }))}
      currentValue={status}
      canChange={!orderCompleted && canChange}
      onChange={onChange}
      history={history}
      historyExtra={(close) => (
        <ApprovalVersionRows versions={versions} currentVersion={currentVersion} status={status} onOpenVersion={onOpenVersion} onOpened={close} showPrices={showPrices} />
      )}
    />
  );
}
