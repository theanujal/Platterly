"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { DrawerForm, FormDrawer, useIsDirty } from "@/components/catalog/form-drawer";
import { Input } from "@/components/ui/input";
import { useSensitive } from "@/components/sensitive-access";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { recordStockTransactionAction } from "../actions";
import { useKitchenToday } from "@/lib/time/use-kitchen-today";
import { useMoney } from "@/lib/money/use-money";

const TYPE_VALUES = ["STOCK_IN", "STOCK_OUT", "ADJUSTMENT"] as const;

interface StockTransactionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  name: string;
  unit: string;
  currentStock: number;
  /** The item tracks expiry, so a new batch needs an expiry date. */
  tracksExpiry: boolean;
}

export function StockTransactionDialog({ open, onOpenChange, itemId, name, unit, currentStock, tracksExpiry }: StockTransactionDialogProps) {
  const t = useTranslations("inventory");
  return (
    <FormDrawer open={open} onOpenChange={onOpenChange} title={t("movement.title", { name })}>
      <StockTransactionForm onOpenChange={onOpenChange} itemId={itemId} unit={unit} currentStock={currentStock} tracksExpiry={tracksExpiry} />
    </FormDrawer>
  );
}

// The form lives inside the drawer so its state starts fresh every time the drawer opens (and a discard really discards).
function StockTransactionForm({
  onOpenChange,
  itemId,
  unit,
  currentStock,
  tracksExpiry,
}: Pick<StockTransactionDialogProps, "onOpenChange" | "itemId" | "unit" | "currentStock" | "tracksExpiry">) {
  const t = useTranslations("inventory");
  const showCost = useSensitive().supplierCosts;
  const { symbol } = useMoney();
  const router = useRouter();
  const kitchenToday = useKitchenToday();
  const [type, setType] = useState<(typeof TYPE_VALUES)[number]>("STOCK_IN");
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  // The batch a Stock In (or a positive adjustment) starts: what it cost, when it expires, which lot.
  const [unitCost, setUnitCost] = useState("");
  const [costUnknown, setCostUnknown] = useState(false);
  const [costNote, setCostNote] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [lotNumber, setLotNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty({ type, quantity, note, unitCost, costUnknown, costNote, expiryDate, lotNumber });
  const startsBatch = type === "STOCK_IN" || (type === "ADJUSTMENT" && Number.parseFloat(quantity) > 0);
  const isFree = type === "STOCK_IN" && !costUnknown && unitCost.trim() !== "" && Number.parseFloat(unitCost) === 0;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (type === "STOCK_IN" && showCost && !costUnknown && unitCost.trim() === "") return setError(t("movement.errors.costRequired"));
    if (isFree && costNote.trim().length < 3) return setError(t("movement.errors.freeReason"));
    if (startsBatch && tracksExpiry && !expiryDate) return setError(t("movement.errors.expiryRequired"));
    setPending(true);

    const formData = new FormData();
    formData.set("type", type);
    formData.set("quantity", quantity);
    formData.set("note", note);
    if (type === "STOCK_IN") {
      formData.set("costUnknown", String(costUnknown));
      if (!costUnknown) formData.set("unitCost", unitCost);
      if (isFree) formData.set("costNote", costNote);
    }
    if (startsBatch) {
      if (expiryDate) formData.set("expiryDate", expiryDate);
      if (lotNumber) formData.set("lotNumber", lotNumber);
    }

    const result = await recordStockTransactionAction(itemId, formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onOpenChange(false);
    setQuantity("");
    setNote("");
    router.refresh();
  }

  return (
    <DrawerForm dirty={dirty} onSubmit={handleSubmit} error={error} pending={pending} submitLabel={t("movement.submit")} onCancel={() => onOpenChange(false)}>
      <p className="text-sm text-muted-foreground">
        {t.rich("movement.current", { count: String(currentStock), unit, value: (chunks) => <span className="font-medium text-foreground">{chunks}</span> })}
      </p>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="stock-type">{t("movement.type")}</Label>
        <Select items={Object.fromEntries(TYPE_VALUES.map((v) => [v, t(`movement.types.${v}`)]))} value={type} onValueChange={(v) => setType((v as typeof type) ?? type)}>
          <SelectTrigger id="stock-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPE_VALUES.map((value) => (
              <SelectItem key={value} value={value}>
                {t(`movement.types.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="stock-quantity">
          {t(type === "ADJUSTMENT" ? "movement.adjustment" : "movement.quantity", { unit })}
        </Label>
        <Input id="stock-quantity" type="number" step="0.001" required value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </div>
      {type === "STOCK_IN" && showCost && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-4">
          <Label htmlFor="stock-cost">{t("movement.unitCost", { unit, symbol })}</Label>
          <Input id="stock-cost" type="number" min="0" step="0.01" disabled={costUnknown} value={costUnknown ? "" : unitCost} onChange={(e) => setUnitCost(e.target.value)} />
          <label className="flex items-center gap-2 text-sm" htmlFor="stock-cost-unknown">
            <Checkbox id="stock-cost-unknown" checked={costUnknown} onCheckedChange={(checked) => setCostUnknown(checked === true)} />
            {t("movement.costUnknown")}
          </label>
          {isFree && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stock-cost-note">{t("movement.whyFree")}</Label>
              <Input id="stock-cost-note" maxLength={300} placeholder={t("movement.freePlaceholder")} value={costNote} onChange={(e) => setCostNote(e.target.value)} />
            </div>
          )}
        </div>
      )}
      {startsBatch && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stock-expiry">{t(tracksExpiry ? "movement.expiry" : "movement.expiryOptional")}</Label>
            <DateRangePicker
              id="stock-expiry"
              ariaLabel={t("movement.expiry")}
              single
              placeholder={t("movement.pickDate")}
              minDate={kitchenToday}
              startDate={expiryDate}
              endDate={expiryDate}
              onChange={(d) => setExpiryDate(d)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stock-lot">{t("movement.lot")}</Label>
            <Input id="stock-lot" maxLength={60} value={lotNumber} onChange={(e) => setLotNumber(e.target.value)} />
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="stock-note">{t("movement.note")}</Label>
        <Textarea id="stock-note" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
    </DrawerForm>
  );
}
