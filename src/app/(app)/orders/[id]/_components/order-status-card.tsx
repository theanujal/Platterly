"use client";

import { ReceiptText } from "lucide-react";
import { type Tone, ORDER_STATUS_ORDER, ORDER_STATUS_TONE } from "@/modules/orders/order-status";
import { useTranslations } from "next-intl";
import { StatusPanel, type StatusHistoryEntry } from "../../_components/status-panel";
import { changeOrderStatusAction } from "../../actions";
import type { OrderStatus } from "@/generated/prisma/enums";

/** The order's status in the sidebar on every tab but Menu Approval, laid out like Approval Status: the status, what it means and who changed it last, with the manual change (reason required) and the history in a drawer (AJ, 2026-10-16). */
export function OrderStatusCard({ orderId, status, hint, history, canChange = true, extraBadges }: { extraBadges?: { label: string; tone: Tone }[]; orderId: string; status: OrderStatus; hint: string; history: StatusHistoryEntry[]; /** Changing it by hand needs `orders: edit`; the restricted approval view shows the history only. */ canChange?: boolean }) {
  const tOrder = useTranslations("orderStatus");
  const t = useTranslations("orders.statusCard");
  return (
    <StatusPanel
      idPrefix="order-status"
      compact
      title={t("title")}
      icon={ReceiptText}
      currentLabel={t("current", { status: tOrder(status) })}
      currentTone={ORDER_STATUS_TONE[status]}
      hint={hint}
      options={ORDER_STATUS_ORDER.map((value) => ({ value, label: tOrder(value) }))}
      currentValue={status}
      canChange={canChange && status !== "COMPLETED"}
      onChange={(value, reason) => changeOrderStatusAction(orderId, value as OrderStatus, reason)}
      history={history}
      extraBadges={extraBadges}
    />
  );
}
