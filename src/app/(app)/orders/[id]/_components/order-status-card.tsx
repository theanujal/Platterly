"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ReceiptText, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { type Tone, KITCHEN_STATUS_TONE, MENU_SELECTION_STATUS_TONE, ORDER_STATUS_ORDER, ORDER_STATUS_TONE } from "@/modules/orders/order-status";
import { useTranslations } from "next-intl";
import { useUnsavedOrderEdits } from "@/modules/menu-approvals/_components/review/approval-save-slot";
import { reviewActions } from "../../../menu-approvals/_components/review-actions";
import { StatusPanel, type StatusHistoryEntry } from "../../_components/status-panel";
import { changeOrderStatusAction } from "../../actions";
import type { KitchenProductionStatus, MenuSelectionStatus, OrderStatus } from "@/generated/prisma/enums";

/** The order's menu approval, as far as this card needs it. */
export interface OrderMenuState {
  menuSelectionId: string;
  status: MenuSelectionStatus;
  kitchenProductionStatus: KitchenProductionStatus;
}

/**
 * The order's status in the sidebar on every tab but Menu Approval, laid out like Approval Status: the status, what it means and who changed it last, with the
 * manual change (reason required) and the history in a drawer (AJ, 2026-10-16). Once the menu is with the kitchen, the kitchen's stage is its main line (#135).
 */
export function OrderStatusCard({ orderId, status, hint, history, canChange = true, canApprove = false, menu = null }: { orderId: string; status: OrderStatus; hint: string; history: StatusHistoryEntry[]; /** Changing it by hand needs `orders: edit`; the restricted approval view shows the history only. */ canChange?: boolean; /** `menus: approve`: shows Send to Kitchen and Recall here too (#130). */ canApprove?: boolean; menu?: OrderMenuState | null }) {
  const tOrder = useTranslations("orderStatus");
  const tMenu = useTranslations("menuApprovalStatus");
  const tKitchen = useTranslations("kitchenStage");
  const tDetail = useTranslations("orders.detail");
  const t = useTranslations("orders.statusCard");
  const withKitchen = menu?.status === "FINAL_LOCKED";
  const extraBadges: { label: string; tone: Tone }[] = menu ? [{ label: tDetail("menuStatus", { status: tMenu(menu.status) }), tone: MENU_SELECTION_STATUS_TONE[menu.status] }] : [];
  // The newest stage change, unless the stage was set some other way since.
  const stageChange = history.find((entry) => entry.subject === "KITCHEN");
  const changed = stageChange?.toStatus === menu?.kitchenProductionStatus ? stageChange : undefined;
  const editable = canChange && status !== "COMPLETED";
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
      canChange={editable}
      onChange={(value, reason) => changeOrderStatusAction(orderId, value as OrderStatus, reason)}
      history={history}
      extraBadges={extraBadges}
      lead={withKitchen ? { label: tDetail("kitchenStatus", { status: tKitchen(menu.kitchenProductionStatus) }), tone: KITCHEN_STATUS_TONE[menu.kitchenProductionStatus], changedAt: changed?.createdAt ?? null, by: changed?.actorName ?? null } : undefined}
      actions={menu ? (change) => <MenuActions menu={menu} canApprove={canApprove} onRecallFromKitchen={editable && status === "SENT_TO_KITCHEN" ? () => change("PENDING_REVIEW") : null} /> : undefined}
    />
  );
}

/**
 * Send to Kitchen and Recall, the same two buttons as the Menu Approval tab, at hand on the other tabs (#130). A menu already with the kitchen can be recalled
 * until the kitchen starts: that is the manual change back to Pending Review, so it asks for a reason, and the server refuses it once work has started.
 */
function MenuActions({ menu, canApprove, onRecallFromKitchen }: { menu: OrderMenuState; canApprove: boolean; onRecallFromKitchen: (() => void) | null }) {
  const router = useRouter();
  const t = useTranslations("menuApprovalReview");
  const unsaved = useUnsavedOrderEdits();
  const [pending, setPending] = useState<"recall" | "approve" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(kind: "recall" | "approve", action: (id: string) => Promise<{ ok: true } | { ok: false; error: string }>) {
    // Both use the saved order, and sending it closes it for edits: anything unsaved on the form would be lost.
    if (unsaved) return setError(t("pricing.unsaved"));
    setPending(kind);
    setError(null);
    const result = await action(menu.menuSelectionId);
    setPending(null);
    if (!result.ok) return setError(result.error);
    router.refresh();
  }

  const approved = canApprove && menu.status === "CUSTOMER_APPROVED";
  const recallable = approved || (canApprove && (menu.status === "SENT_TO_CUSTOMER" || menu.status === "CUSTOMER_REVIEWING"));
  const recallKitchen = menu.status === "FINAL_LOCKED" && menu.kitchenProductionStatus === "PENDING" ? onRecallFromKitchen : null;
  if (!recallable && !recallKitchen) return null;
  // Long labels (ml, ta) wrap inside the card.
  const wrap = "h-auto min-h-11 max-w-full shrink whitespace-normal py-2 text-center";
  return (
    <div className="flex flex-col gap-2" data-testid="order-status-actions">
      <div className="flex flex-wrap gap-2">
        {approved && (
          <Button type="button" className={wrap} disabled={pending !== null} onClick={() => void run("approve", reviewActions.approveAndSendToKitchen)}>
            {pending === "approve" ? t("actions.sending") : t("actions.approve")}
          </Button>
        )}
        <Button type="button" className={wrap} variant="outline" disabled={pending !== null} onClick={recallKitchen ?? (() => void run("recall", reviewActions.recall))}>
          <Undo2 data-icon="inline-start" />
          {pending === "recall" ? t("actions.recalling") : t("actions.recall")}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
