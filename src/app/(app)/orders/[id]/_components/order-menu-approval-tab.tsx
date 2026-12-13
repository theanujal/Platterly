"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { NUMBER_LOCALE } from "@/lib/format/locale";
import { ClipboardCheck, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MENU_SELECTION_STATUS_TONE } from "@/modules/orders/order-status";
import { ApprovalActionBar } from "@/modules/menu-approvals/_components/review/approval-action-bar";
import { ApprovalReviewBody } from "@/modules/menu-approvals/_components/review/approval-review-body";
import { useApprovalSavePublisher, useUnsavedOrderEdits } from "@/modules/menu-approvals/_components/review/approval-save-slot";
import { useApprovalController } from "@/modules/menu-approvals/_components/review/use-approval-controller";
import type { MenuApprovalReviewProps } from "@/modules/menu-approvals/_components/review/types";
import { reviewActions } from "../../../menu-approvals/_components/review-actions";
import { sendMenuForApprovalAction, startMenuApprovalAction } from "../../../menu-approvals/actions";

/** What the "not started" state needs: no approval exists for this order yet. */
export interface NotStartedInfo {
  orderId: string;
  /** The viewer may start it (`menus: approve`) and the order can have one (an Event Type, not Completed or Cancelled). */
  canStart: boolean;
  /** Why it can't start, in words, when `canStart` is false. */
  reason: string | null;
}

/**
 * The order's Menu Approval tab (Menu Approvals + Orders merge, Phase 2): the review itself (the old `/menu-approvals/[id]` page redirects here), built from the shared
 * components and the server actions, with the order page around it. The viewer's capabilities decide which controls show; the server
 * checks every action again. With no approval yet it offers to start one.
 */
export function OrderMenuApprovalTab({ data, notStarted }: { data: MenuApprovalReviewProps | null; notStarted: NotStartedInfo }) {
  if (!data) return <NotStarted info={notStarted} />;
  return <Review data={data} />;
}


/**
 * The customer's page is a frozen copy taken when the menu was sent, so a later change to the adults, children, price, meals or dishes
 * never reaches it by itself (AJ, 2026-10-16). Say so, say what differs, and offer to send the current order as the next version, which
 * also ends the old link. Nothing changes under the customer silently: they may be about to approve the price they see.
 */
function StaleLinkNotice({ menuSelectionId, freshness, unsavedOrderEdits }: { menuSelectionId: string; freshness: NonNullable<MenuApprovalReviewProps["freshness"]>; unsavedOrderEdits: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = useTranslations("orders.menuTab");
  const tReview = useTranslations("menuApprovalReview");
  const priceDiffers = Math.abs(freshness.sentTotal - freshness.currentTotal) >= 0.005;
  async function resend() {
    if (unsavedOrderEdits) return setError(tReview("errors.unsavedOrderEdits"));
    setPending(true);
    setError(null);
    const result = await sendMenuForApprovalAction({ menuSelectionId }, undefined, true);
    setPending(false);
    if (!result.ok) return setError(result.error);
    router.refresh();
  }
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning" data-testid="approval-stale-notice">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="flex min-w-0 flex-1 items-start gap-2">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>
            {priceDiffers ? t("olderPrice", { amount: `₹${freshness.sentTotal.toLocaleString(NUMBER_LOCALE, { maximumFractionDigits: 2 })}` }) : t("olderVersion")}
          </span>
        </p>
        <Button type="button" size="md" disabled={pending} onClick={() => void resend()}>
          {pending ? t("sending") : t("resend")}
        </Button>
      </div>
      <ul className="flex list-disc flex-col gap-0.5 pl-9 text-xs">
        {freshness.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

function Review({ data }: { data: MenuApprovalReviewProps }) {
  const router = useRouter();
  const pathname = usePathname();
  const unsavedOrderEdits = useUnsavedOrderEdits();
  const t = useTranslations("orders.menuTab");
  const tReview = useTranslations("menuApprovalReview");
  const tStatus = useTranslations("menuApprovalStatus");
  const c = useApprovalController({
    data,
    // Sending uses what is saved: with unsaved edits on the order (guests, price, venue) it would leave them out without a word.
    actions: { ...reviewActions, send: async (id) => (unsavedOrderEdits ? { ok: false, error: tReview("errors.unsavedOrderEdits") } : reviewActions.send(id)) },
    // The tab stays open while a version is viewed (Phase 4's redirects use the same address).
    navigation: {
      openVersion: (versionNumber) => router.push(`${pathname}?tab=approval&version=${versionNumber}`),
      backToCurrent: () => router.push(`${pathname}?tab=approval`),
    },
  });
  // The order page's Save buttons save the meal plan while this tab is open; the latest save is kept in a ref so they never call a stale one.
  const publisher = useApprovalSavePublisher();
  const saveRef = useRef(c.handleSave);
  useEffect(() => {
    saveRef.current = c.handleSave;
  });
  const canSave = data.capabilities.canAct && c.editable && c.shownVersion === null;
  useEffect(() => {
    if (!publisher) return;
    publisher(canSave ? { save: () => saveRef.current(), dirty: c.dirty, saving: c.pending === "save" } : null);
    return () => publisher(null);
  }, [publisher, canSave, c.dirty, c.pending]);
  return (
    <>
      {data.freshness?.stale && data.capabilities.canAct && <StaleLinkNotice menuSelectionId={data.menuSelectionId} freshness={data.freshness} unsavedOrderEdits={unsavedOrderEdits} />}
      <Card className="gap-3 px-5 [--card-spacing:--spacing(5)]" data-testid="approval-tab-header">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl font-semibold">{t("title")}</h2>
              <Badge variant={MENU_SELECTION_STATUS_TONE[data.status]} className="max-w-full whitespace-normal" data-testid="approval-tab-status">
                {tStatus(data.status)}
              </Badge>
              <span className="text-sm text-muted-foreground">{t("version", { number: data.currentVersion })}</span>
              {!data.capabilities.canAct && <Badge variant="neutral">{t("viewOnly")}</Badge>}
            </div>
            <p className="text-sm text-muted-foreground">{tReview(`hint.${data.status}`)}</p>
          </div>
          {data.capabilities.canAct && (
            <ApprovalActionBar
              status={data.status}
              hasSentVersion={data.versions.length > 0}
              viewingVersion={c.shownVersion !== null}
              editable={c.editable}
              withCustomer={c.withCustomer}
              pending={c.pending}
              dirty={c.dirty}
              showSave={!publisher}
              onSave={c.handleSave}
              onSend={c.handleSend}
              onRecall={c.handleRecall}
              onApprove={c.handleApprove}
            />
          )}
        </div>
      </Card>
      <ApprovalReviewBody data={data} c={c} actions={reviewActions} cardsInSidebar />
    </>
  );
}

function NotStarted({ info }: { info: NotStartedInfo }) {
  const router = useRouter();
  const t = useTranslations("orders.menuTab");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setPending(true);
    setError(null);
    const result = await startMenuApprovalAction(info.orderId);
    setPending(false);
    if (!result.ok) return setError(result.error);
    router.refresh();
  }

  return (
    <Card className="gap-4 px-5 [--card-spacing:--spacing(5)]" data-testid="approval-not-started">
      <div className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <ClipboardCheck className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">{t("notStartedTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("notStartedBody")}</p>
        </div>
        <Badge variant="neutral">{t("notStarted")}</Badge>
      </div>
      {info.reason && <p className="text-sm text-muted-foreground">{info.reason}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {info.canStart && (
        <div>
          <Button type="button" disabled={pending} onClick={start}>
            {pending ? t("starting") : t("start")}
          </Button>
        </div>
      )}
    </Card>
  );
}
