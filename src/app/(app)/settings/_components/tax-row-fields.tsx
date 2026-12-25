"use client";

import { Hash, Percent } from "lucide-react";
import type { TaxLine } from "@platterly/contract/tax";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type TaxFormRow = { name: string; rate: string; number: string };

/** One row for each tax the country allows: the saved lines, or the names to start with. */
export function taxFormRows(lines: TaxLine[], preset: readonly string[], maxLines: number): TaxFormRow[] {
  return Array.from({ length: maxLines }, (_, i) => {
    const line = lines[i];
    return { name: line?.name ?? (lines.length ? "" : (preset[i] ?? "")), rate: line ? String(line.rate) : "", number: line?.number ?? "" };
  });
}

/** Tax names and rates as they are typed, for the kitchen (Payments) and for one location (Kitchen Rules). */
export function TaxRowFields({ offered, rows, onChange }: { offered: readonly string[]; rows: TaxFormRow[]; onChange: (rows: TaxFormRow[]) => void }) {
  const setRow = (index: number, change: Partial<TaxFormRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...change } : row)));
  return (
    <>
      {rows.map((row, i) => (
        <div key={i} className="grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
          {offered.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`tax-name-${i}`}>{i === 0 ? "Tax" : "Second tax (optional)"}</Label>
              <Select value={row.name || null} onValueChange={(v) => setRow(i, { name: v ?? "" })}>
                <SelectTrigger id={`tax-name-${i}`} className="w-full">
                  <SelectValue placeholder="Choose a tax" />
                </SelectTrigger>
                <SelectContent>
                  {offered.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`tax-rate-${i}`}>{offered.length > 1 ? "Rate (%)" : `${row.name} rate (%)`}</Label>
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
    </>
  );
}
