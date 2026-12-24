"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { taxLabel, type ChargedTaxLine } from "@platterly/contract/tax";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useMoney } from "@/lib/money/use-money";
import type { OrderTaxSetup, TaxRow } from "@/modules/orders/order-tax";

/** The tax of one order or quotation (W6): on or off, its lines, and an edit for the rates. Shared by both forms. */
export function OrderTaxFields({ setup, rows, off, charged, onChange }: { setup: OrderTaxSetup; rows: TaxRow[]; off: boolean; charged: ChargedTaxLine[]; onChange: (change: { tax?: TaxRow[]; taxOff?: boolean }) => void }) {
  const t = useTranslations("orders.form.tax");
  const tErrors = useTranslations("orders.errors");
  const { money } = useMoney();
  const [editing, setEditing] = useState(false);
  const { india, extra, invoiced, defaults, names, maxLines, maxRate } = setup;
  // Nothing to show when the kitchen charges no tax and this one has none either.
  if (defaults.length === 0 && (!extra || rows.length === 0)) return null;
  if (!extra && !india) return null;

  const on = !off && (!extra || rows.length > 0);
  const label = india ? t("chargeGst") : t("chargeTax");
  const setRow = (index: number, change: Partial<TaxRow>) =>
    onChange({ tax: Array.from({ length: maxLines }, (_, i) => ({ ...(rows[i] ?? { name: names.length === 1 ? names[0] : "", rate: "" }), ...(i === index ? change : {}) })) });

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-5" data-testid="order-tax">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor="order-tax-switch" className="text-base font-semibold">{label}</Label>
          <p className="text-sm text-muted-foreground">{invoiced ? tErrors("taxInvoiced") : !extra ? t("inside") : on ? t("onTop") : t("none")}</p>
        </div>
        <Switch
          id="order-tax-switch"
          aria-label={label}
          checked={on}
          disabled={invoiced}
          onCheckedChange={(next) => onChange({ taxOff: !next, ...(next && extra && rows.length === 0 ? { tax: defaults } : {}) })}
        />
      </div>
      {on && extra && (
        <>
          {charged.map((line) => (
            <div key={line.name} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-muted-foreground">{taxLabel(line)}</span>
              <span className="font-medium">{money(line.amount)}</span>
            </div>
          ))}
          {editing &&
            Array.from({ length: maxLines }, (_, i) => rows[i] ?? { name: "", rate: "" }).map((row, i) => (
              <div key={i} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {names.length > 1 && (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor={`order-tax-name-${i}`}>{i === 0 ? t("tax") : t("secondTax")}</Label>
                    <Select value={row.name || null} onValueChange={(name) => setRow(i, { name: name ?? "", number: undefined })}>
                      <SelectTrigger id={`order-tax-name-${i}`} className="w-full">
                        <SelectValue placeholder={t("choose")} />
                      </SelectTrigger>
                      <SelectContent>
                        {names.map((name) => (
                          <SelectItem key={name} value={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`order-tax-rate-${i}`}>{t("rate")}</Label>
                  <Input id={`order-tax-rate-${i}`} type="number" min={0} max={maxRate} step="0.001" value={row.rate} onChange={(e) => setRow(i, { rate: e.target.value })} />
                </div>
              </div>
            ))}
          {!invoiced && (
            <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setEditing((open) => !open)}>
              {!editing && <Pencil className="size-4" />} {editing ? t("done") : t("edit")}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
