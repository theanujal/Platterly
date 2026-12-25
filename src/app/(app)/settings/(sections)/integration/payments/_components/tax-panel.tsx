"use client";

import { useState } from "react";
import { FileText, Hash } from "lucide-react";
import type { TaxLine } from "@platterly/contract/tax";
import { Button } from "@/components/ui/button";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { PanelHeader, SettingsPanel } from "../../../../_components/settings-ui";
import { TaxRowFields, taxFormRows } from "../../../../_components/tax-row-fields";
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
  const [rows, setRows] = useState(() => taxFormRows(tax.lines, tax.preset, tax.maxLines));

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
        <TaxRowFields offered={tax.offered} rows={rows} onChange={setRows} />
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
