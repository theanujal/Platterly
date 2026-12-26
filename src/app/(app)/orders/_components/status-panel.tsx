"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, History, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { type Tone } from "@/modules/orders/order-status";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { cn } from "cn";
import { SummaryCard } from "./order-form-parts";
import { TONE_SURFACE } from "./order-display";
import type { LucideIcon } from "lucide-react";

export interface StatusHistoryEntry {
  id: string;
  /** KITCHEN: a stage the kitchen picked (`listOrderHistory`). */
  subject: "ORDER" | "MENU_APPROVAL" | "KITCHEN";
  fromStatus: string | null;
  toStatus: string;
  source: "AUTOMATIC" | "MANUAL";
  trigger: string | null;
  reason: string | null;
  actorName: string | null;
  createdAt: Date;
}

type Result = { ok: true } | { ok: false; error: string };

/** The reason a hand-made change needs is at least this long, the same as the server's rule. */
const MIN_REASON = 5;

function formatWhen(date: Date, locale: Locale) {
  return new Date(date).toLocaleString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

function HistoryItem({ entry }: { entry: StatusHistoryEntry }) {
  const tOrder = useTranslations("orderStatus");
  const tMenu = useTranslations("menuApprovalStatus");
  const tKitchen = useTranslations("kitchenStage");
  const tHistory = useTranslations("statusHistory");
  const locale = useLocale() as Locale;
  const t = (entry.subject === "ORDER" ? tOrder : entry.subject === "KITCHEN" ? tKitchen : tMenu) as unknown as { (key: string): string; has(key: string): boolean };
  // A status from an older version of the app may have no label any more: show it as it was saved.
  const labelFor = (status: string | null) => (!status ? "—" : t.has(status) ? t(status) : status);
  const manual = entry.source === "MANUAL";
  return (
    <li className="flex flex-col gap-1 rounded-lg bg-muted p-3 text-sm" data-testid="status-history-entry">
      <div className="flex flex-wrap items-center gap-1.5 font-medium">
        <span>{labelFor(entry.fromStatus)}</span>
        <ArrowRight className="size-3.5 text-muted-foreground" />
        <span>{labelFor(entry.toStatus)}</span>
        <Badge variant={manual ? "warning" : "neutral"} className="ml-auto">
          {entry.subject === "KITCHEN" ? tHistory("kitchen") : manual ? tHistory("manual") : tHistory("automatic")}
        </Badge>
      </div>
      {entry.reason && <p className="whitespace-pre-wrap text-foreground">“{entry.reason}”</p>}
      <p className="text-xs text-muted-foreground">
        {[manual ? (entry.actorName ?? tHistory("someone")) : entry.trigger, manual ? entry.trigger : entry.actorName, formatWhen(entry.createdAt, locale)]
          .filter(Boolean)
          .join(" · ")}
      </p>
    </li>
  );
}

/**
 * The status card shared by the Order sidebar, the Menu Approval tab and the restricted order view (AJ, 2026-09-30): the current status and what it
 * means, a "Change status" select that asks for a reason, and the recorded history. Anyone may see the history; `canChange` gates the select.
 */
export function StatusPanel({
  title,
  icon,
  currentLabel,
  currentTone,
  hint,
  extra,
  options,
  currentValue,
  canChange,
  onChange,
  history,
  idPrefix,
  requireEdit = false,
  compact = false,
  description,
  historyName = "status",
  historyExtra,
  extraBadges,
  lead,
  actions,
}: {
  title: string;
  icon: LucideIcon;
  currentLabel: string;
  currentTone: Tone;
  hint?: string;
  /** Small text after the badge, e.g. "Version 2". */
  extra?: string;
  options: { value: string; label: string }[];
  currentValue: string;
  canChange: boolean;
  onChange: (value: string, reason: string) => Promise<Result>;
  history: StatusHistoryEntry[];
  idPrefix: string;
  /** The change select stays hidden until Edit is pressed (the Order Details tab, AJ 2026-10-16). */
  requireEdit?: boolean;
  /**
   * The sidebar card of the Menu Approval and the order status (AJ, 2026-10-16): a short card (status, `summary` lines, who changed it last) with
   * "View <historyName> history". The manual change select, the full timeline and `historyExtra` live in that drawer instead of staying open in the sidebar.
   */
  compact?: boolean;
  /** Compact only: the line under the card title; defaults to `hint`. */
  description?: string;
  /** Compact only: the link and drawer title, e.g. "approval" -> "View approval history" (default "status"). */
  historyName?: string;
  /** Compact only: more for the history dialog (the menu versions); gets a function that closes the dialog. */
  historyExtra?: (close: () => void) => React.ReactNode;
  /** Compact only: more labelled badges beside the status badge, e.g. the menu approval and kitchen stages on the Order Status card. */
  extraBadges?: { label: string; tone: Tone }[];
  /** Compact only: the main line above the badges, e.g. the kitchen's stage, with when it changed and who changed it (#135). */
  lead?: { label: string; tone: Tone; changedAt: Date | null; by: string | null };
  /** Compact only: buttons under the status; gets a function that opens the change dialog (reason required) for a status. */
  actions?: (change: (value: string) => void) => React.ReactNode;
}) {
  const router = useRouter();
  const t = useTranslations("statusHistory");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const [pendingValue, setPendingValue] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState(false);

  const targetLabel = options.find((o) => o.value === pendingValue)?.label ?? "";

  async function confirm() {
    if (!pendingValue) return;
    if (reason.trim().length < MIN_REASON) {
      setError(t("reasonRequired"));
      return;
    }
    setSaving(true);
    setError(null);
    const result = await onChange(pendingValue, reason);
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPendingValue(null);
    setReason("");
    setEditing(false);
    router.refresh();
  }

  function close() {
    setPendingValue(null);
    setReason("");
    setError(null);
  }

  if (compact) {
    const last = history[0];
    return (
      <SummaryCard icon={icon} title={title} description={description ?? hint}>
        {lead && (
          <div className={cn("flex flex-col gap-0.5 rounded-lg p-3", TONE_SURFACE[lead.tone])} data-testid="status-lead">
            <span className="text-base font-semibold">{lead.label}</span>
            {lead.changedAt && <span className="text-xs text-muted-foreground">{[formatWhen(lead.changedAt, locale), lead.by].filter(Boolean).join(" · ")}</span>}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {/* Long translated statuses (ml) wrap inside the card instead of running past it. */}
          <Badge variant={currentTone} className="max-w-full whitespace-normal">{currentLabel}</Badge>
          {extraBadges?.map((b) => (
            <Badge key={b.label} variant={b.tone} className="max-w-full whitespace-normal">
              {b.label}
            </Badge>
          ))}
        </div>
        {last && !(lead?.changedAt && last.createdAt <= lead.changedAt) && (
          <p className="text-xs text-muted-foreground" data-testid="status-last-update">
            {t("lastUpdated", { when: formatWhen(last.createdAt, locale) })}
          </p>
        )}
        {actions?.(setPendingValue)}
        <Button type="button" variant="link" size="sm" className="w-fit px-0 text-info" onClick={() => setHistoryOpen(true)}>
          {t("viewHistory", { name: historyName })}
          <ArrowRight data-icon="inline-end" />
        </Button>

      <Dialog open={pendingValue !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("changeTo", { target: targetLabel })}</DialogTitle>
            <DialogDescription>{t("changeHelp")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-reason`} required>
              {t("reason")}
            </Label>
            <Textarea
              id={`${idPrefix}-reason`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("reasonPlaceholder")}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" disabled={saving} onClick={confirm}>
              <Pencil data-icon="inline-start" />
              {saving ? t("saving") : t("changeStatus")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

        <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
          <SheetContent className="w-full gap-0 p-0 data-[side=right]:sm:max-w-md">
            <SheetHeader className="gap-1 border-b border-border p-5 pr-14">
              <SheetTitle className="text-lg capitalize">{t("historyTitle", { name: historyName })}</SheetTitle>
              <SheetDescription>{historyExtra ? t("historyDescriptionWithVersions") : t("historyDescription")}</SheetDescription>
            </SheetHeader>
            <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
              {canChange && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${idPrefix}-change`} className="text-xs">
                    {t("changeManually")}
                  </Label>
                  <Select
                    items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
                    value={currentValue}
                    onValueChange={(value) => {
                      if (value && value !== currentValue) {
                        setHistoryOpen(false);
                        setPendingValue(value);
                      }
                    }}
                  >
                    <SelectTrigger id={`${idPrefix}-change`} className="w-full" aria-label={t("changeStatus")}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {options.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="flex flex-col gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <History className="size-4 text-muted-foreground" />
                  {t("statusHistory")}
                </span>
                {history.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{t("empty")}</p>
                ) : (
                  <ul className="flex flex-col gap-2">
                    {history.map((entry) => (
                      <HistoryItem key={entry.id} entry={entry} />
                    ))}
                  </ul>
                )}
              </div>
              {historyExtra?.(() => setHistoryOpen(false))}
            </div>
          </SheetContent>
        </Sheet>
      </SummaryCard>
    );
  }

  return (
    <SummaryCard
      icon={icon}
      title={title}
      action={
        requireEdit && canChange ? (
          <Button type="button" variant="outline" size="md" aria-label={editing ? t("cancelChange") : t("editStatus")} onClick={() => setEditing((on) => !on)}>
            {editing ? (
              tCommon("cancel")
            ) : (
              <>
                <Pencil data-icon="inline-start" />
                {t("edit")}
              </>
            )}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={currentTone}>{currentLabel}</Badge>
        {extra && <span className="text-sm text-muted-foreground">{extra}</span>}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}

      {canChange && (!requireEdit || editing) && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${idPrefix}-change`} className="text-xs">
            {t("changeManually")}
          </Label>
          <Select
            items={Object.fromEntries(options.map((o) => [o.value, o.label]))}
            value={currentValue}
            onValueChange={(value) => {
              if (value && value !== currentValue) setPendingValue(value);
            }}
          >
            <SelectTrigger id={`${idPrefix}-change`} className="w-full" aria-label={t("changeStatus")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="flex flex-col gap-2 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <History className="size-4 text-muted-foreground" />
            {t("statusHistoryHeading")}
          </span>
          {history.length > 3 && (
            <Button type="button" variant="link" size="sm" className="px-0 text-info" onClick={() => setHistoryOpen(true)}>
              {t("viewAll")}
            </Button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.slice(0, 3).map((entry) => (
              <HistoryItem key={entry.id} entry={entry} />
            ))}
          </ul>
        )}
      </div>

      <Dialog open={pendingValue !== null} onOpenChange={(open) => !open && close()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("changeTo", { target: targetLabel })}</DialogTitle>
            <DialogDescription>{t("changeHelp")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${idPrefix}-reason`} required>
              {t("reason")}
            </Label>
            <Textarea
              id={`${idPrefix}-reason`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t("reasonPlaceholder")}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {tCommon("cancel")}
            </Button>
            <Button type="button" disabled={saving} onClick={confirm}>
              <Pencil data-icon="inline-start" />
              {saving ? t("saving") : t("changeStatus")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("statusHistory")}</DialogTitle>
            <DialogDescription>{t("historyDescription")}</DialogDescription>
          </DialogHeader>
          <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto">
            {history.map((entry) => (
              <HistoryItem key={entry.id} entry={entry} />
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </SummaryCard>
  );
}
