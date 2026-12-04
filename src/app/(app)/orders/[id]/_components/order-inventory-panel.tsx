"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Box, Boxes, CircleAlert, PackageCheck, Undo2 } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconInput } from "@/components/ui/icon-input";
import { Search } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { returnOrderItemAction, sendOrderItemsAction } from "../../../kitchen-dashboard/production/actions";
import { formatRupees } from "@/components/catalog/catalog-display";
import { cn } from "cn";

export interface OrderInventoryLineData {
  inventoryId: string;
  name: string;
  unit: string;
  fromRecipes: number;
  extra: number;
  required: number;
  sent: number;
  remaining: number;
  surplus: number;
  inStock: number;
  short: number;
  forDishes: string[];
  sentCost: number;
  sentCostUnknown: number;
}

export interface OrderInventoryData {
  guests: number;
  servings: number;
  extraPercent: number;
  lines: OrderInventoryLineData[];
  withoutRecipe: string[];
  /** Dishes whose recipe is still a Draft: not approved for production, so not counted. */
  draftRecipe: string[];
  approved: boolean;
  closed: boolean;
  canSend: boolean;
  canReturn: boolean;
  blockedReason: string | null;
}

const HEAD = "h-12 px-2.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase";
const num = (n: number) => String(Math.round(n * 1000) / 1000);

/**
 * The order's Inventory tab (AJ, 2026-10-10), laid out like the reference: on the left what the order requires, with every
 * item that is short or has no recipe highlighted, and the button that sends the items; on the right what has been sent,
 * the stock now available, and an undo arrow that returns an item to the shelf. Extra items (no recipe) are added below
 * the list. Sending can only happen once the customer has approved the menu, and re-sending sends only the difference.
 */
/** `showCosts`: the viewer holds the supplier-costs right. Without it the server sends zero costs and the cost tile and columns are not drawn. */
export function OrderInventoryPanel({ orderId, data, canEdit, extrasSlot, showCosts = true }: { orderId: string; data: OrderInventoryData; canEdit: boolean; extrasSlot: React.ReactNode; showCosts?: boolean }) {
  const router = useRouter();
  const t = useTranslations("orders.inventory");
  const tCommon = useTranslations("common");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "short" | "to-send" | "sent">("all");

  const required = data.lines.filter((l) => l.required > 0);
  const toSend = data.lines.filter((l) => l.remaining > 0);
  const shortLines = toSend.filter((l) => l.short > 0);
  const sentLines = data.lines.filter((l) => l.sent > 0);
  const surplusLines = data.lines.filter((l) => l.surplus > 0);
  const lineStatus = (l: OrderInventoryLineData) => (l.short > 0 ? "short" : l.remaining === 0 ? "sent" : "to-send");
  const needle = query.trim().toLowerCase();
  const shown = required.filter(
    (l) => (filter === "all" || lineStatus(l) === filter) && (!needle || l.name.toLowerCase().includes(needle) || l.forDishes.some((d) => d.toLowerCase().includes(needle))),
  );
  // One unit across everything sent reads as a quantity ("8.6 kg"); mixed units can only be counted.
  const sentUnits = new Set(sentLines.map((l) => l.unit));
  const sentTotalText = sentUnits.size === 1 ? `${num(sentLines.reduce((sum, l) => sum + l.sent, 0))} ${[...sentUnits][0]}` : t("items", { count: sentLines.length });

  async function send() {
    setPending(true);
    const result = await sendOrderItemsAction(orderId);
    setPending(false);
    setConfirmOpen(false);
    if (!result.ok) return setNotice({ ok: false, text: result.error });
    setNotice({
      ok: true,
      text: result.shortages.length > 0 ? t("sentShort", { items: result.shortages.map((s) => `${s.name} (${s.short})`).join(", ") }) : t("sentOk"),
    });
    router.refresh();
  }

  async function giveBack(line: OrderInventoryLineData) {
    setBusyId(line.inventoryId);
    const result = await returnOrderItemAction(orderId, line.inventoryId);
    setBusyId(null);
    setNotice(result.ok ? { ok: true, text: result.message } : { ok: false, text: result.error });
    router.refresh();
  }

  return (
    <div className="@container flex flex-col gap-4" data-testid="order-inventory">
      {/* Side by side only when each card can be wide enough for its table (the order page has a sidebar, so the viewport width says little). */}
      <div className="grid grid-cols-1 items-start gap-4 @6xl:grid-cols-2">
        <Card className="h-full" data-testid="inventory-required-card">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Boxes className="size-4" />
                </span>
                <CardTitle className="text-lg">{t("requiredTitle")}</CardTitle>
              </div>
              <span className="text-sm text-muted-foreground">{t("items", { count: required.length })}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {data.guests > 0
                ? t("guestsHelp", { guests: data.guests, extra: data.extraPercent, servings: data.servings })
                : t("addGuests")}
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {!data.approved && !data.closed && (
              <p className="flex items-start gap-2 rounded-lg bg-info/10 p-3 text-sm text-info" data-testid="inventory-not-approved">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                {data.blockedReason}
              </p>
            )}
            {data.withoutRecipe.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning" data-testid="inventory-without-recipe">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {t("noRecipe", { dishes: data.withoutRecipe.join(", ") })}{" "}
                  <Link href="/recipes" className="font-medium underline underline-offset-2">{t("addRecipes")}</Link>
                </span>
              </p>
            )}
            {data.draftRecipe.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning" data-testid="inventory-draft-recipe">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {t("draftRecipe", { dishes: data.draftRecipe.join(", ") })}{" "}
                  <Link href="/recipes" className="font-medium underline underline-offset-2">{t("activateRecipe")}</Link>
                </span>
              </p>
            )}
            {shortLines.length > 0 && (
              <p className="flex items-start gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" data-testid="inventory-short-alert">
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
                <span>
                  {t("notEnough", { items: shortLines.map((l) => t("shortBy", { item: l.name, amount: num(l.short), unit: l.unit })).join(", ") })}{" "}
                  <Link href="/purchasing/new?from=low-stock" className="font-medium underline underline-offset-2">{t("orderMore")}</Link>
                </span>
              </p>
            )}

            {required.length === 0 ? (
              <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">{t("nothingRequired")}</p>
            ) : (
              <>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="min-w-0 flex-1">
                    <IconInput icon={Search} aria-label={t("searchAria")} placeholder={t("searchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} className="w-full" />
                  </div>
                  <Select
                    items={{ all: t("filter.all"), short: t("filter.short"), "to-send": t("filter.toSend"), sent: t("filter.sent") }}
                    value={filter}
                    onValueChange={(v) => setFilter((v as typeof filter) ?? "all")}
                  >
                    <SelectTrigger aria-label={t("filterAria")} className="w-full sm:w-44">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">{t("filter.all")}</SelectItem>
                      <SelectItem value="short">{t("filter.short")}</SelectItem>
                      <SelectItem value="to-send">{t("filter.toSend")}</SelectItem>
                      <SelectItem value="sent">{t("filter.sent")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="overflow-hidden rounded-lg border border-border">
                  <Table>
                    <TableHeader className="bg-muted">
                      <TableRow>
                        <TableHead className={HEAD}>{t("columns.item")}</TableHead>
                        <TableHead className={HEAD}>
                          {t("columns.requiredQty")}
                          <span className="block text-[11px] font-normal normal-case">{t("columns.forThisOrder")}</span>
                        </TableHead>
                        <TableHead className={HEAD}>{t("columns.currentStock")}</TableHead>
                        <TableHead className={HEAD}>{t("columns.status")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shown.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">{t("noMatch")}</TableCell>
                        </TableRow>
                      )}
                      {shown.map((line) => {
                        const isShort = line.short > 0;
                        return (
                          <TableRow key={line.inventoryId} data-testid="required-line" data-short={isShort} className={cn(isShort && "bg-destructive/5")}>
                            <TableCell className="px-2.5 py-3">
                              <span className="flex items-center gap-3">
                                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                                  <Boxes className="size-5" />
                                </span>
                                <span className="flex min-w-0 flex-col">
                                  <span className="text-sm font-medium">{line.name}</span>
                                  <span className="text-xs text-muted-foreground">
                                    {line.unit}
                                    {line.extra > 0 && ` · ${t("extraItem")}`}
                                    {line.forDishes.length > 0 && ` · ${t("forDishes", { dishes: line.forDishes.join(", ") })}`}
                                  </span>
                                </span>
                              </span>
                            </TableCell>
                            <TableCell className="px-2.5 py-3 text-sm font-semibold whitespace-nowrap">{num(line.required)} {line.unit}</TableCell>
                            <TableCell className="px-2.5 py-3 text-sm whitespace-nowrap">{num(line.inStock)} {line.unit}</TableCell>
                            <TableCell className="px-2.5 py-3">
                              {isShort ? (
                                <Badge variant="danger" className="px-2 py-0.5 text-[11px]">{t("shortAmount", { amount: num(line.short) })}</Badge>
                              ) : line.remaining === 0 ? (
                                <Badge variant="success" className="px-2 py-0.5 text-[11px]">{t("filter.sent")}</Badge>
                              ) : (
                                <Badge variant="neutral" className="px-2 py-0.5 text-[11px]">{t("filter.toSend")}</Badge>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}

            {canEdit && (
              <div className="flex flex-col gap-2">
                <Button type="button" size="lg" disabled={!data.canSend || pending} onClick={() => setConfirmOpen(true)} aria-describedby={data.blockedReason ? "send-items-why" : undefined}>
                  <PackageCheck />
                  {t("sendButton")}
                </Button>
                {data.blockedReason && data.approved && (
                  <p id="send-items-why" className="text-center text-xs text-muted-foreground">
                    {data.blockedReason}
                  </p>
                )}
                {!data.approved && !data.closed && (
                  <p id="send-items-why" className="text-center text-xs text-muted-foreground">
                    {t("availableOnce")}
                  </p>
                )}
              </div>
            )}
            {surplusLines.length > 0 && (
              <p className="rounded-lg bg-info/10 p-3 text-sm text-info" data-testid="inventory-surplus">
                {t("menuChanged", { items: surplusLines.map((l) => t("moreThanNeeded", { item: l.name, amount: num(l.surplus), unit: l.unit })).join(", ") })}
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="h-full" data-testid="inventory-sent-card">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Boxes className="size-4" />
                </span>
                <CardTitle className="text-lg">{t("sentTitle")}</CardTitle>
              </div>
              <span className="text-sm text-muted-foreground">{t("itemsAdded", { count: sentLines.length })}</span>
            </div>
            <p className="text-sm text-muted-foreground">{t("sentHelp")}</p>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {notice && (
              <p role={notice.ok ? "status" : "alert"} className={cn("rounded-lg border px-3 py-2 text-sm", notice.ok ? "border-success/25 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive")}>
                {notice.text}
              </p>
            )}
            <div className={cn("grid divide-x divide-border rounded-lg bg-muted p-4", showCosts ? "grid-cols-2" : "grid-cols-1")} data-testid="sent-summary">
              <div className="flex flex-col gap-1 pr-4">
                <span className="text-xs text-muted-foreground">{t("totalSent")}</span>
                <span className="text-2xl font-semibold" data-testid="sent-total">{sentLines.length === 0 ? "—" : sentTotalText}</span>
              </div>
              {showCosts && (
              <div className="flex flex-col gap-1 pl-4" data-testid="sent-cost">
                <span className="text-xs text-muted-foreground">{t("totalCostBatch")}</span>
                <span className="text-2xl font-semibold">{sentLines.length === 0 ? "—" : formatRupees(sentLines.reduce((sum, l) => sum + l.sentCost, 0))}</span>
                {sentLines.some((l) => l.sentCostUnknown > 0) && <span className="text-xs text-muted-foreground">{t("leavesOutUnknown")}</span>}
              </div>
              )}
            </div>
            {sentLines.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-border">
                <Table>
                  <TableHeader className="bg-muted">
                    <TableRow>
                      <TableHead className={HEAD}>{t("columns.item")}</TableHead>
                      <TableHead className={HEAD}>{t("columns.qtySent")}</TableHead>
                      {showCosts && <TableHead className={HEAD}>{t("columns.batchCost")}</TableHead>}
                      {showCosts && <TableHead className={HEAD}>{t("columns.totalCost")}</TableHead>}
                      <TableHead className={`${HEAD} w-12`}><span className="sr-only">{t("returnToStock")}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sentLines.map((line) => {
                      const costed = line.sent - line.sentCostUnknown;
                      return (
                        <TableRow key={line.inventoryId} data-testid="sent-line">
                          <TableCell className="px-2.5 py-3">
                            <span className="flex items-center gap-3">
                              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                                <Boxes className="size-5" />
                              </span>
                              <span className="flex min-w-0 flex-col">
                                <span className="text-sm font-medium">{line.name}</span>
                                <span className="text-xs text-muted-foreground">{line.forDishes.length > 0 ? t("forDishes", { dishes: line.forDishes.join(", ") }) : line.extra > 0 ? t("extraItem") : ""}</span>
                                <span className={cn("text-xs font-medium", line.inStock > 0 ? "text-success" : "text-destructive")} data-testid="sent-available">
                                  {t("available", { amount: num(line.inStock), unit: line.unit })}
                                </span>
                              </span>
                            </span>
                          </TableCell>
                          <TableCell className="px-2.5 py-3 text-sm whitespace-nowrap" data-testid="sent-quantity">{num(line.sent)} {line.unit}</TableCell>
                          {showCosts && <TableCell className="px-2.5 py-3 text-sm whitespace-nowrap">{costed > 0 ? `${formatRupees(line.sentCost / costed)} / ${line.unit}` : "—"}</TableCell>}
                          {showCosts && (
                            <TableCell className="px-2.5 py-3 text-sm font-semibold whitespace-nowrap">
                              {costed > 0 ? formatRupees(line.sentCost) : "—"}
                              {line.sentCostUnknown > 0 && <span className="block text-xs font-normal text-muted-foreground">{t("costUnknown", { amount: num(line.sentCostUnknown), unit: line.unit })}</span>}
                            </TableCell>
                          )}
                          <TableCell className="px-2.5 py-3 text-right">
                            {canEdit && data.canReturn && (
                              <Button type="button" variant="ghost" size="icon-sm" aria-label={t("returnItem", { item: line.name })} title={t("returnToStock")} disabled={busyId === line.inventoryId} onClick={() => giveBack(line)}>
                                <Undo2 className="size-4 text-info" />
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
            <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-border bg-muted/40 px-4 py-8 text-center">
              <span className="mb-1 flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Box className="size-6" />
              </span>
              <p className="text-sm font-medium">{sentLines.length === 0 ? t("nothingSent") : t("noOtherSent")}</p>
              <p className="text-xs text-muted-foreground">{t("willAppear")}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {extrasSlot}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("confirmBody")}
              {shortLines.length > 0 ? t("confirmShort", { items: shortLines.map((l) => l.name).join(", "), count: shortLines.length }) : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto text-sm">
            {toSend.map((l) => (
              <li key={l.inventoryId} className="flex justify-between gap-3">
                <span>{l.name}</span>
                <span className="font-medium">{num(Math.min(l.remaining, l.inStock))} {l.unit}</span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={send}>
              {pending ? t("sending") : t("sendItems")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
