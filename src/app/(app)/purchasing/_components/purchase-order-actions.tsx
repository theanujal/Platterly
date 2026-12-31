"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { CheckCheck, ClipboardList, Copy, MessageSquare, PackageCheck, Pencil, Trash2, XCircle } from "lucide-react";
import { WhatsAppIcon } from "@/components/icons/whatsapp-icon";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { useKitchenToday } from "@/lib/time/use-kitchen-today";
import { useMoney } from "@/lib/money/use-money";
import { DrawerForm, FormDrawer, useIsDirty } from "@/components/catalog/form-drawer";
import { cancelPurchaseOrderAction, deletePurchaseOrderAction, markOrderedAction, receiveStockAction, type ActionResult } from "../actions";

export interface ReceiveLine {
  itemId: string;
  name: string;
  unit: string;
  remaining: number;
  /** Perishable items must have an expiry date. */
  expiryRequired: boolean;
  /** The item's last known cost, shown as a hint. */
  lastCost: number | null;
}

type Confirm = { title: string; text: string; label: string; cancelLabel?: string; run: () => Promise<ActionResult>; destructive?: boolean; then?: "list" | "stay" };

/** The buttons that move a purchase order along, each asking first where it cannot be undone. */
export function PurchaseOrderActions({
  id,
  number,
  status,
  receiveLines,
  canEdit,
  canDelete,
  supplierName,
  message,
  waLink,
  smsLink,
  hasReceipts,
  orderPlacedOn,
}: {
  id: string;
  number: string;
  status: "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  receiveLines: ReceiveLine[];
  canEdit: boolean;
  canDelete: boolean;
  supplierName: string;
  /** The WhatsApp text for this order (no prices). */
  message: string;
  /** Click-to-chat link with the message; null when the supplier has no usable phone number; undefined when the kitchen's WhatsApp button is off (W8). */
  waLink: string | null | undefined;
  /** The same for a text message (W8): absent when the kitchen's text button is off. */
  smsLink?: string | null;
  hasReceipts: boolean;
  /** YYYY-MM-DD the order was raised; a delivery cannot be dated before it. */
  orderPlacedOn: string;
}) {
  const t = useTranslations("purchasing.actions");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [noPhoneOpen, setNoPhoneOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  async function runConfirmed() {
    if (!confirm) return;
    setPending(true);
    setError(null);
    const result = await confirm.run();
    setPending(false);
    if (!result.ok) return setError(result.error);
    const then = confirm.then;
    setConfirm(null);
    if (then === "list") router.push("/purchasing");
    router.refresh();
  }

  // A receipt books prices, so it is offered only to a viewer the page gave receipt lines (the supplier-costs right).
  const canReceive = (status === "ORDERED" || status === "PARTIALLY_RECEIVED") && receiveLines.length > 0;

  // Opening WhatsApp is not sending. The order stays a draft until the person says they sent it.
  const askSent = (text: string): Confirm => ({
    title: t("sent.title"),
    text,
    label: t("sent.yes"),
    cancelLabel: t("sent.notYet"),
    run: () => markOrderedAction(id),
  });
  async function copyDetails() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {canEdit && status === "DRAFT" && (
          <>
            <Button variant="outline" render={<Link href={`/purchasing/${id}/edit`} />} nativeButton={false}>
              <Pencil /> {t("edit")}
            </Button>
            {waLink === undefined ? null : waLink ? (
              <Button
                render={<a href={waLink} target="_blank" rel="noopener noreferrer" />}
                nativeButton={false}
                onClick={() => setConfirm(askSent(t("sent.textWhatsapp", { supplier: supplierName, number })))}
              >
                <WhatsAppIcon className="size-4" /> {t("sendWhatsapp")}
              </Button>
            ) : (
              <Button onClick={() => setNoPhoneOpen(true)}>
                <WhatsAppIcon className="size-4" /> {t("sendWhatsapp")}
              </Button>
            )}
            {smsLink === undefined ? null : smsLink ? (
              <Button render={<a href={smsLink} />} nativeButton={false} onClick={() => setConfirm(askSent(t("sent.textSms", { supplier: supplierName, number })))}>
                <MessageSquare className="size-4" /> {t("sendSms")}
              </Button>
            ) : (
              <Button onClick={() => setNoPhoneOpen(true)}>
                <MessageSquare className="size-4" /> {t("sendSms")}
              </Button>
            )}
            <Button variant="outline" onClick={() => setConfirm(askSent(t("sent.textOther", { number })))}>
              <PackageCheck /> {t("markOrdered")}
            </Button>
          </>
        )}
        {canEdit && canReceive && (
          <Button onClick={() => setReceiveOpen(true)}>
            <PackageCheck /> {t(status === "PARTIALLY_RECEIVED" ? "receiveRemaining" : "receive")}
          </Button>
        )}
        {(status === "RECEIVED" || (hasReceipts && status === "CANCELLED")) && (
          <Button variant="outline" render={<a href="#receipts" />} nativeButton={false}>
            <ClipboardList /> {t("receipts")}
          </Button>
        )}
        {canEdit && (status === "DRAFT" || status === "ORDERED") && (
          <Button
            variant="outline"
            onClick={() =>
              setConfirm({
                title: t("cancel.title", { number }),
                text: t("cancel.text"),
                label: t("cancelOrder"),
                run: () => cancelPurchaseOrderAction(id),
                destructive: true,
              })
            }
          >
            <XCircle /> {t("cancelOrder")}
          </Button>
        )}
        {canDelete && (status === "DRAFT" || status === "CANCELLED") && (
          <Button
            variant="outline"
            onClick={() =>
              setConfirm({
                title: t("deleteConfirm.title", { number }),
                text: t("deleteConfirm.text"),
                label: t("delete"),
                run: () => deletePurchaseOrderAction(id),
                destructive: true,
                then: "list",
              })
            }
          >
            <Trash2 /> {t("delete")}
          </Button>
        )}
      </div>
      {canEdit && status === "DRAFT" && (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="draft-receive-hint">
          {t("draftHint")}
        </p>
      )}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm?.title}</AlertDialogTitle>
            <AlertDialogDescription>{confirm?.text}</AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{confirm?.cancelLabel ?? t("back")}</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm?.destructive ? "destructive" : "default"}
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void runConfirmed();
              }}
            >
              {pending ? tCommon("working") : confirm?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={noPhoneOpen} onOpenChange={setNoPhoneOpen}>
        {/* Wider than the default 384 px on desktop: its three buttons need about 435 px in one row, and spilled past the card. */}
        <AlertDialogContent className="data-[size=default]:sm:max-w-lg">
          <AlertDialogHeader>
            {/* With the kitchen's text button on (W8) the dialog speaks of a phone number, not WhatsApp; WhatsApp-only kitchens keep today's words. */}
            <AlertDialogTitle>{t(smsLink === undefined ? "noPhone.title" : "noPhone.titleAny", { supplier: supplierName })}</AlertDialogTitle>
            <AlertDialogDescription>{t(smsLink === undefined ? "noPhone.text" : "noPhone.textAny")}</AlertDialogDescription>
          </AlertDialogHeader>
          <pre className="max-h-48 overflow-y-auto rounded-lg bg-muted p-3 text-sm whitespace-pre-wrap">{message}</pre>
          <AlertDialogFooter>
            <Button type="button" variant="outline" onClick={() => void copyDetails()}>
              <Copy /> {t(copied ? "noPhone.copied" : "noPhone.copy")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setNoPhoneOpen(false);
                setConfirm(askSent(t("sent.textAnother", { number })));
              }}
            >
              {t("noPhone.sentOther")}
            </Button>
            <AlertDialogCancel>{tCommon("close")}</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {receiveOpen && <ReceiveDrawer id={id} number={number} lines={receiveLines} orderPlacedOn={orderPlacedOn} onClose={() => setReceiveOpen(false)} />}
    </>
  );
}

interface LineValues {
  quantity: string;
  unitCost: string;
  costNote: string;
  expiryDate: string;
  lotNumber: string;
  authoriseExtra: boolean;
  extraReason: string;
}

const EMPTY_LINE: LineValues = { quantity: "", unitCost: "", costNote: "", expiryDate: "", lotNumber: "", authoriseExtra: false, extraReason: "" };

function ReceiveDrawer({ id, number, lines, orderPlacedOn, onClose }: { id: string; number: string; lines: ReceiveLine[]; orderPlacedOn: string; onClose: () => void }) {
  const t = useTranslations("purchasing.receive");
  const { symbol } = useMoney();
  const tPurchasing = useTranslations("purchasing");
  const router = useRouter();
  const today = useKitchenToday();
  // One key per opening of the drawer: if the same submission is sent twice (a double click, a retry after a lost reply)
  // the second one is recognised and adds nothing.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [header, setHeader] = useState({ receivedDate: today, invoiceNumber: "", notes: "" });
  const [values, setValues] = useState<Record<string, LineValues>>({});
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty({ header, values });
  const open = lines.filter((l) => l.remaining > 0);
  const valueOf = (itemId: string): LineValues => values[itemId] ?? EMPTY_LINE;
  const setLine = (itemId: string, patch: Partial<LineValues>) => setValues((v) => ({ ...v, [itemId]: { ...valueOf(itemId), ...patch } }));
  // A delivery cannot already have expired: the earliest expiry is today, or the received date if that is later.
  const earliestExpiry = header.receivedDate > today ? header.receivedDate : today;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!header.receivedDate) return setError(t("errors.date"));
    const entered = open.filter((l) => Number.parseFloat(valueOf(l.itemId).quantity) > 0);
    if (entered.length === 0) return setError(t("errors.none"));
    for (const l of entered) {
      const v = valueOf(l.itemId);
      const quantity = Number.parseFloat(v.quantity);
      const cost = Number.parseFloat(v.unitCost);
      if (v.unitCost.trim() === "" || Number.isNaN(cost)) return setError(t("errors.cost", { name: l.name }));
      if (cost < 0) return setError(t("errors.negative", { name: l.name }));
      if (cost === 0 && v.costNote.trim().length < 3) return setError(t("errors.free", { name: l.name }));
      if (quantity > l.remaining + 0.0005 && (!v.authoriseExtra || v.extraReason.trim().length < 3))
        return setError(t("errors.over", { name: l.name, quantity: String(quantity), remaining: String(l.remaining) }));
      if (l.expiryRequired && !v.expiryDate) return setError(t("errors.expiry", { name: l.name }));
    }
    setPending(true);
    const result = await receiveStockAction(id, {
      idempotencyKey,
      receivedDate: header.receivedDate,
      invoiceNumber: header.invoiceNumber,
      notes: header.notes,
      lines: entered.map((l) => {
        const v = valueOf(l.itemId);
        const quantity = Number.parseFloat(v.quantity);
        return {
          itemId: l.itemId,
          quantity,
          unitCost: Number.parseFloat(v.unitCost),
          costNote: Number.parseFloat(v.unitCost) === 0 ? v.costNote : "",
          extraReason: quantity > l.remaining + 0.0005 ? v.extraReason : "",
          expiryDate: v.expiryDate,
          lotNumber: v.lotNumber,
        };
      }),
    });
    setPending(false);
    if (!result.ok) return setError(result.error);
    onClose();
    router.refresh();
  }

  return (
    <FormDrawer
      open
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={t("title", { number })}
      description={t("description")}
    >
      <DrawerForm dirty={dirty} onSubmit={submit} error={error} pending={pending} submitLabel={t("submit")} onCancel={onClose}>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/30 bg-accent px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-accent-foreground">{t("allArrived")}</p>
            <p className="text-xs text-muted-foreground">{t(open.some((l) => l.expiryRequired) ? "fillHintExpiry" : "fillHint")}</p>
          </div>
          <Button
            type="button"
            onClick={() =>
              setValues((v) =>
                Object.fromEntries(open.map((l) => [l.itemId, { ...EMPTY_LINE, ...(v[l.itemId] ?? {}), quantity: String(l.remaining), authoriseExtra: false, extraReason: "" }])),
              )
            }
          >
            <CheckCheck /> {t("everything")}
          </Button>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="recv-date">{t("receivedOn")}</Label>
            <DateRangePicker
              id="recv-date"
              ariaLabel={t("receivedOn")}
              single
              placeholder={t("pickDate")}
              minDate={orderPlacedOn}
              maxDate={today}
              startDate={header.receivedDate}
              endDate={header.receivedDate}
              onChange={(d) => setHeader((h) => ({ ...h, receivedDate: d }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="recv-invoice">{t("invoice")}</Label>
            <Input id="recv-invoice" maxLength={60} value={header.invoiceNumber} onChange={(e) => setHeader((h) => ({ ...h, invoiceNumber: e.target.value }))} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="recv-notes">{tPurchasing("form.notesLabel")}</Label>
            <Input id="recv-notes" maxLength={1000} value={header.notes} onChange={(e) => setHeader((h) => ({ ...h, notes: e.target.value }))} />
          </div>
        </div>
        {open.map((l) => {
          const v = valueOf(l.itemId);
          const quantity = Number.parseFloat(v.quantity);
          const extra = quantity > l.remaining + 0.0005 ? Math.round((quantity - l.remaining) * 1000) / 1000 : 0;
          const free = v.unitCost.trim() !== "" && Number.parseFloat(v.unitCost) === 0;
          return (
            <div key={l.itemId} className="flex flex-col gap-3 rounded-lg border border-border p-4">
              <p className="text-sm font-medium">
                {l.name}{" "}
                <span className="font-normal text-muted-foreground">
                  {l.lastCost !== null ? t("remainingCost", { remaining: String(l.remaining), unit: l.unit, cost: String(l.lastCost), symbol }) : t("remaining", { remaining: String(l.remaining), unit: l.unit })}
                </span>
              </p>
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`recv-${l.itemId}`}>{t("quantity", { unit: l.unit })}</Label>
                  <Input
                    id={`recv-${l.itemId}`}
                    aria-label={t("quantityFor", { name: l.name })}
                    type="number"
                    min="0"
                    step="0.001"
                    value={v.quantity}
                    onChange={(e) => setLine(l.itemId, { quantity: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`cost-${l.itemId}`}>{t("unitCost", { unit: l.unit, symbol })}</Label>
                  <Input
                    id={`cost-${l.itemId}`}
                    aria-label={t("unitCostFor", { name: l.name })}
                    type="number"
                    min="0"
                    step="0.01"
                    value={v.unitCost}
                    onChange={(e) => setLine(l.itemId, { unitCost: e.target.value })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`exp-${l.itemId}`}>{t(l.expiryRequired ? "expiry" : "expiryOptional")}</Label>
                  <DateRangePicker
                    id={`exp-${l.itemId}`}
                    ariaLabel={t("expiryFor", { name: l.name })}
                    single
                    placeholder={t("pickDate")}
                    minDate={earliestExpiry}
                    startDate={v.expiryDate}
                    endDate={v.expiryDate}
                    onChange={(d) => setLine(l.itemId, { expiryDate: d })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`lot-${l.itemId}`}>{t("lot")}</Label>
                  <Input
                    id={`lot-${l.itemId}`}
                    aria-label={t("lotFor", { name: l.name })}
                    maxLength={60}
                    value={v.lotNumber}
                    onChange={(e) => setLine(l.itemId, { lotNumber: e.target.value })}
                  />
                </div>
              </div>
              {free && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`free-${l.itemId}`}>{t("free")}</Label>
                  <Input
                    id={`free-${l.itemId}`}
                    aria-label={t("freeFor", { name: l.name })}
                    maxLength={300}
                    placeholder={t("freePlaceholder")}
                    value={v.costNote}
                    onChange={(e) => setLine(l.itemId, { costNote: e.target.value })}
                  />
                </div>
              )}
              {extra > 0 && (
                <div className="flex flex-col gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3" data-testid="extra-delivery">
                  <p className="text-sm font-medium text-warning">
                    {t("extra", { extra: String(extra), unit: l.unit })}
                  </p>
                  <label className="flex items-center gap-2 text-sm" htmlFor={`extra-${l.itemId}`}>
                    <Checkbox
                      id={`extra-${l.itemId}`}
                      aria-label={t("authoriseFor", { name: l.name })}
                      checked={v.authoriseExtra}
                      onCheckedChange={(checked) => setLine(l.itemId, { authoriseExtra: checked === true })}
                    />
                    {t("authorise", { extra: String(extra), unit: l.unit })}
                  </label>
                  {v.authoriseExtra && (
                    <Input
                      aria-label={t("extraFor", { name: l.name })}
                      maxLength={300}
                      placeholder={t("extraPlaceholder")}
                      value={v.extraReason}
                      onChange={(e) => setLine(l.itemId, { extraReason: e.target.value })}
                    />
                  )}
                </div>
              )}
            </div>
          );
        })}
      </DrawerForm>
    </FormDrawer>
  );
}
