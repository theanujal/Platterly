"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FormDrawer } from "@/components/catalog/form-drawer";
import { useMoney } from "@/lib/money/use-money";
import { useSensitive } from "@/components/sensitive-access";
import { Input } from "@/components/ui/input";
import { confirmBatchCostAction, listBatchesAction, setBatchStatusAction, type BatchRow, type BatchesResult } from "../actions";

const fmt = (iso: string | null, locale: Locale) => (iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

function StateBadge({ batch }: { batch: BatchRow }) {
  const t = useTranslations("inventory.batches.state");
  if (batch.state === "expired") return <Badge variant="danger">{t("expired")}</Badge>;
  if (batch.state === "quarantined") return <Badge variant="warning">{t("quarantined")}</Badge>;
  if (batch.state === "empty") return <Badge variant="neutral">{t("empty")}</Badge>;
  if (batch.expiringSoon) return <Badge variant="warning">{t("soon")}</Badge>;
  return <Badge variant="success">{t("usable")}</Badge>;
}

/**
 * The batches an item's stock is made of (AJ, 2026-10-15): oldest first, which is the order stock is used and costed (FIFO).
 * The kitchen is advised to use the batch that expires soonest (FEFO) when that differs. Expired and quarantined batches are
 * never used automatically; a batch can be held back and released here.
 */
export function BatchesDrawer({
  open,
  onOpenChange,
  itemId,
  name,
  unit,
  canEdit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  name: string;
  unit: string;
  canEdit: boolean;
}) {
  const t = useTranslations("inventory.batches");
  return (
    <FormDrawer open={open} onOpenChange={onOpenChange} size="xl" title={t("title", { name })} description={t("description")}>
      <BatchesBody itemId={itemId} unit={unit} canEdit={canEdit} />
    </FormDrawer>
  );
}

// Inside the drawer, so it loads fresh every time the drawer opens.
function BatchesBody({ itemId, unit, canEdit }: { itemId: string; unit: string; canEdit: boolean }) {
  const t = useTranslations("inventory.batches");
  const tInv = useTranslations("inventory");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const showCost = useSensitive().supplierCosts;
  const { money } = useMoney();
  const router = useRouter();
  const [data, setData] = useState<BatchesResult | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The batch whose unknown cost is being confirmed, with what was typed.
  const [confirming, setConfirming] = useState<{ id: string; cost: string; note: string } | null>(null);

  useEffect(() => {
    let current = true;
    void listBatchesAction(itemId).then((result) => current && setData(result));
    return () => {
      current = false;
    };
  }, [itemId, reload]);

  async function toggle(batch: BatchRow) {
    setBusy(batch.id);
    setError(null);
    const result = await setBatchStatusAction(itemId, batch.id, batch.state === "quarantined" ? "ACTIVE" : "QUARANTINED");
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setReload((n) => n + 1);
    router.refresh();
  }

  async function confirmCost() {
    if (!confirming) return;
    setError(null);
    const cost = Number.parseFloat(confirming.cost);
    if (confirming.cost.trim() === "" || Number.isNaN(cost)) return setError(t("errors.costRequired"));
    if (cost < 0) return setError(t("errors.costNegative"));
    if (cost === 0 && confirming.note.trim().length < 3) return setError(t("errors.freeReason"));
    setBusy(confirming.id);
    const result = await confirmBatchCostAction(itemId, confirming.id, cost, confirming.note);
    setBusy(null);
    if (!result.ok) return setError(result.error);
    setConfirming(null);
    setReload((n) => n + 1);
    router.refresh();
  }

  const shown = data && data.ok ? data.batches.filter((b) => b.state !== "empty") : [];
  const recommended = data && data.ok ? data.batches.find((b) => b.id === data.recommendedBatchId) : undefined;
  const fifoFirst = shown.find((b) => b.fifoRank === 1);

  return (
    <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
      {!data ? (
        <p className="text-sm text-muted-foreground">{t("loading")}</p>
      ) : !data.ok ? (
        <p role="alert" className="text-sm text-destructive">
          {data.error}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            {[
              [t("position.onHand"), data.position.stockCount],
              [t("position.usable"), data.position.usable],
              [t("position.expired"), data.position.expired],
              [t("position.quarantined"), data.position.quarantined],
            ].map(([label, value]) => (
              <div key={label as string} className="rounded-lg bg-muted px-3 py-2">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold">
                  {Math.round((value as number) * 1000) / 1000} <span className="text-sm font-normal text-muted-foreground">{unit}</span>
                </p>
              </div>
            ))}
          </div>
          {data.position.unbatched > 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
              {t("unbatched", { count: String(data.position.unbatched), unit })}
            </p>
          )}
          {recommended && fifoFirst && recommended.id !== fifoFirst.id && (
            <p data-testid="fefo-advice" className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
              {t("fefo", { date: fmt(recommended.expiryDate, locale) })}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {shown.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <div className="overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
              <table className="w-full text-sm">
                <thead className="bg-muted text-left text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  <tr>
                    <th className="px-3 py-3">{t("columns.useOrder")}</th>
                    <th className="px-3 py-3">{t("columns.received")}</th>
                    <th className="px-3 py-3">{t("columns.lot")}</th>
                    <th className="px-3 py-3">{t("columns.expiry")}</th>
                    {showCost && <th className="px-3 py-3">{t("columns.unitCost")}</th>}
                    <th className="px-3 py-3">{t("columns.left")}</th>
                    <th className="px-3 py-3">{t("columns.status")}</th>
                    <th className="px-3 py-3">
                      <span className="sr-only">{t("columns.actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => (
                    <tr key={b.id} data-testid="batch-row" className="border-t border-border">
                      <td className="px-3 py-3 font-semibold">{b.fifoRank ?? "—"}</td>
                      <td className="px-3 py-3">
                        {fmt(b.receivedDate, locale)}
                        <span className="block text-xs text-muted-foreground">{t(`source.${b.source}`)}</span>
                      </td>
                      <td className="px-3 py-3">{b.lotNumber ?? "—"}</td>
                      <td className="px-3 py-3">{b.expiryMissing ? <Badge variant="warning">{t("notRecorded")}</Badge> : fmt(b.expiryDate, locale)}</td>
                      {showCost && (
                      <td className="px-3 py-3">
                        {b.unitCost !== null ? (
                          <>
                            {money(b.unitCost)}
                            {b.unitCost === 0 && <span className="block text-xs text-muted-foreground">{b.costNote ? t("freeNote", { note: b.costNote }) : t("free")}</span>}
                          </>
                        ) : confirming?.id === b.id ? (
                          <div className="flex flex-col gap-1.5">
                            <Input
                              aria-label={t("columns.unitCost")}
                              type="number"
                              min="0"
                              step="0.01"
                              className="w-28"
                              value={confirming.cost}
                              onChange={(e) => setConfirming({ ...confirming, cost: e.target.value })}
                            />
                            {confirming.cost.trim() !== "" && Number.parseFloat(confirming.cost) === 0 && (
                              <Input
                                aria-label={tInv("movement.whyFree")}
                                placeholder={tInv("movement.whyFree")}
                                maxLength={300}
                                value={confirming.note}
                                onChange={(e) => setConfirming({ ...confirming, note: e.target.value })}
                              />
                            )}
                            <div className="flex gap-1.5">
                              <Button type="button" size="md" disabled={busy === b.id} onClick={() => void confirmCost()}>
                                {t("saveCost")}
                              </Button>
                              <Button type="button" size="md" variant="outline" onClick={() => setConfirming(null)}>
                                {tCommon("cancel")}
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <span className="flex flex-col items-start gap-1">
                            <span className="text-muted-foreground">{t("notKnown")}</span>
                            {canEdit && b.state !== "empty" && (
                              <Button
                                type="button"
                                variant="outline"
                                size="md"
                                onClick={() => setConfirming({ id: b.id, cost: "", note: "" })}
                                aria-label={t("confirmCostFor", { lot: b.lotNumber ?? b.id.slice(-4) })}
                              >
                                {t("confirmCost")}
                              </Button>
                            )}
                          </span>
                        )}
                      </td>
                      )}
                      <td className="px-3 py-3">
                        {b.remainingQuantity}{" "}
                        <span className="text-muted-foreground">
                          {t("left", { total: String(b.originalQuantity), unit })}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <StateBadge batch={b} />
                      </td>
                      <td className="px-3 py-3 text-right">
                        {canEdit && b.state !== "expired" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="md"
                            disabled={busy === b.id}
                            onClick={() => void toggle(b)}
                            aria-label={t(b.state === "quarantined" ? "releaseFor" : "quarantineFor", { lot: b.lotNumber ?? b.id.slice(-4) })}
                          >
                            {t(b.state === "quarantined" ? "release" : "quarantine")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
