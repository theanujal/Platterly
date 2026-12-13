"use client";

import { Send, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import type { ApprovalPending } from "./types";

/**
 * The stage buttons of the review (Save Changes, Send / Send Updated Menu for Approval, Recall to Edit, Approve & Send to Kitchen).
 * Which ones show follows the menu's status exactly as before; `children` is where the page puts its own link (View Order).
 */
export function ApprovalActionBar({
  status,
  hasSentVersion,
  viewingVersion,
  editable,
  withCustomer,
  pending,
  dirty,
  showSave = true,
  onSave,
  onSend,
  onRecall,
  onApprove,
  children,
}: {
  status: MenuSelectionStatus;
  /** A version was sent before, so the button reads "Send Updated Menu for Approval". */
  hasSentVersion: boolean;
  /** A frozen version is on screen: no stage buttons then. */
  viewingVersion: boolean;
  editable: boolean;
  withCustomer: boolean;
  pending: ApprovalPending;
  dirty: boolean;
  /** Off when the order page's own Save buttons save the meal plan (see approval-save-slot.tsx). */
  showSave?: boolean;
  onSave: () => void;
  onSend: () => void;
  onRecall: () => void;
  onApprove: () => void;
  children?: React.ReactNode;
}) {
  const t = useTranslations("menuApprovalReview.actions");
  // Long labels (ml, ta) wrap inside the card at 375 instead of running past it; one line stays 44 px tall.
  const wrap = "h-auto min-h-11 max-w-full shrink whitespace-normal py-2 text-center";
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="menu-approval-actions">
      {children}
      {!viewingVersion && editable && (
        <>
          {showSave && (
            <Button type="button" className={wrap} variant="outline" disabled={pending !== null || !dirty} onClick={onSave}>
              {pending === "save" ? t("saving") : t("save")}
            </Button>
          )}
          <Button type="button" className={wrap} disabled={pending !== null} onClick={onSend}>
            <Send data-icon="inline-start" />
            {pending === "send" ? t("sending") : hasSentVersion ? t("sendUpdated") : t("send")}
          </Button>
        </>
      )}
      {!viewingVersion && withCustomer && (
        <Button type="button" className={wrap} variant="outline" disabled={pending !== null} onClick={onRecall}>
          <Undo2 data-icon="inline-start" />
          {pending === "recall" ? t("recalling") : t("recall")}
        </Button>
      )}
      {!viewingVersion && status === "CUSTOMER_APPROVED" && (
        <>
          <Button type="button" className={wrap} variant="outline" disabled={pending !== null} onClick={onRecall}>
            <Undo2 data-icon="inline-start" />
            {pending === "recall" ? t("recalling") : t("recall")}
          </Button>
          <Button type="button" className={wrap} disabled={pending !== null} onClick={onApprove}>
            {pending === "approve" ? t("sending") : t("approve")}
          </Button>
        </>
      )}
    </div>
  );
}
