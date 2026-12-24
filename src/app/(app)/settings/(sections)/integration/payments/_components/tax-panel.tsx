"use client";

import { useState } from "react";
import { FileText, Hash, Percent } from "lucide-react";
import type { TaxLine } from "@platterly/contract/tax";
import { Button } from "@/components/ui/button";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PanelHeader, SettingsPanel } from "../../../../_components/settings-ui";
import { saveTaxAction } from "../actions";
import { AutoInvoiceSwitch, Status, useSave } from "./panel-parts";

export interface TaxPanelValues {
  number: string;
  lines: TaxLine[];
  /** From the country file: the tax's name, what its number is called, how many taxes fit, and the names to choose from. */
  title: string;
  idLabel: string;
  maxLines: number;
  offered: readonly string[];
  preset: readonly string[];
}

/** The kitchen's own tax rates, outside India. A blank rate means that tax is not charged. */
export function TaxPanel({ tax, autoInvoice }: { tax: TaxPanelValues; autoInvoice: boolean }) {
  const { pending, message, run } = useSave();
  const [number, setNumber] = useState(tax.number);
  const [rows, setRows] = useState(() =>
    Array.from({ length: tax.maxLines }, (_, i) => {
      const line = tax.lines[i];
      return { name: line?.name ?? (tax.lines.length ? "" : (tax.preset[i] ?? "")), rate: line ? String(line.rate) : "", number: line?.number ?? "" };
    }),
  );
  const setRow = (index: number, change: Partial<(typeof rows)[number]>) => setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...change } : row)));

  return (
    <SettingsPanel>
      <PanelHeader icon={FileText} title={`${tax.title} & invoices`} description="Your tax number, the rates for new orders, and when invoices are created." />
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const formData = new FormData();
          formData.set("number", number);
          for (const row of rows) {
            formData.append("taxName", row.name);
            formData.append("taxRate", row.rate);
            formData.append("taxNumber", row.number);
          }
          void run(() => saveTaxAction(formData), "Tax settings saved.");
        }}
      >
        <div className="flex max-w-sm flex-col gap-1.5">
          <Label htmlFor="tax-id">{tax.idLabel}</Label>
          <IconInput icon={Hash} id="tax-id" value={number} onChange={(e) => setNumber(e.target.value)} maxLength={40} autoComplete="off" />
        </div>
        {rows.map((row, i) => (
          <div key={i} className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
            {tax.offered.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`tax-name-${i}`}>{i === 0 ? "Tax" : "Second tax (optional)"}</Label>
                <Select value={row.name || null} onValueChange={(v) => setRow(i, { name: v ?? "" })}>
                  <SelectTrigger id={`tax-name-${i}`} className="w-full">
                    <SelectValue placeholder="Choose a tax" />
                  </SelectTrigger>
                  <SelectContent>
                    {tax.offered.map((name) => (
                      <SelectItem key={name} value={name}>
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`tax-rate-${i}`}>{tax.offered.length > 1 ? "Rate (%)" : `${row.name} rate (%)`}</Label>
              <IconInput icon={Percent} id={`tax-rate-${i}`} type="number" min={0} max={30} step="0.001" value={row.rate} onChange={(e) => setRow(i, { rate: e.target.value })} />
            </div>
            {(i > 0 || row.number) && (
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor={`tax-number-${i}`}>{row.name ? `${row.name} registration number (optional)` : "Registration number (optional)"}</Label>
                <IconInput icon={Hash} id={`tax-number-${i}`} value={row.number} onChange={(e) => setRow(i, { number: e.target.value })} maxLength={30} autoComplete="off" />
              </div>
            )}
          </div>
        ))}
        <p className="text-xs text-muted-foreground">
          Enter the rates you charge. Ask your accountant if you are not sure. Tax is added on top of your prices on new orders. Leave a rate blank if you do not charge that tax.
        </p>
        <div>
          <Button type="submit" size="md" disabled={pending}>
            {pending ? "Saving…" : "Save Tax"}
          </Button>
        </div>
        <Status message={message} />
      </form>
      <AutoInvoiceSwitch enabled={autoInvoice} />
    </SettingsPanel>
  );
}
