"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { CountryCode } from "@platterly/contract";
import { taxNamesFor } from "@platterly/contract/tax";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toaster";
import type { LocationDetails } from "@/modules/locations/locations";
import { TaxRowFields, taxFormRows } from "../../../../_components/tax-row-fields";
import { updateLocationDetailsAction } from "../actions";

/** What the form needs from the country file. */
export interface LocationCountry {
  code: CountryCode;
  regionLabel: string;
  /** Empty where the region is typed (the UK's county). */
  regions: string[];
  postcodeLabel: string;
  idLabel: string;
  maxLines: number;
}

/** A location's own address and tax, printed on its invoices (W6 Task 7). India has no rates here: they come from the GST settings. */
export function LocationDetailsDialog({ location, country, onClose }: { location: { id: string; name: string; details: LocationDetails }; country: LocationCountry; onClose: () => void }) {
  const router = useRouter();
  const india = country.code === "IN";
  const { taxLines, ...saved } = location.details;
  const [values, setValues] = useState(saved);
  const [ownRates, setOwnRates] = useState(taxLines !== null);
  const { offered, preset } = taxNamesFor(country.code, values.region);
  const [rows, setRows] = useState(() => taxFormRows(taxLines ?? [], preset, country.maxLines));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (key: keyof typeof values, value: string) => setValues((prev) => ({ ...prev, [key]: value }));

  async function save() {
    setPending(true);
    setError(null);
    const lines = rows.filter((row) => row.rate.trim() !== "").map((row) => ({ name: row.name, rate: Number(row.rate), number: row.number }));
    const result = await updateLocationDetailsAction(location.id, { ...values, taxLines: ownRates ? lines : null });
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success("Location saved.");
    onClose();
    router.refresh();
  }

  const field = (key: keyof typeof values, label: string, max: number) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`location-${key}`}>{label}</Label>
      <Input id={`location-${key}`} value={values[key]} maxLength={max} autoComplete="off" onChange={(e) => set(key, e.target.value)} />
    </div>
  );

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{location.name}</DialogTitle>
          <DialogDescription>Printed on the invoices of this location. Leave the street address or the number empty to use your business&apos;s own.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {field("addressLine1", "Street address", 200)}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("city", "City", 100)}
            {country.regions.length === 0 ? (
              field("region", country.regionLabel, 100)
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label>{country.regionLabel}</Label>
                <SearchableSelect aria-label={country.regionLabel} options={["", ...country.regions].map((name) => ({ value: name, label: name || "Not set" }))} value={values.region} onValueChange={(v) => set("region", v)} />
              </div>
            )}
            {field("postalCode", country.postcodeLabel, 20)}
            {field("taxNumber", country.idLabel, 40)}
          </div>
          {!india && (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/60 p-3">
                <div>
                  <Label htmlFor="location-own-rates" className="text-sm font-medium">This location has its own tax rates</Label>
                  <p className="text-xs text-muted-foreground">Off: new orders here use the rates in Settings, Payments.</p>
                </div>
                <Switch
                  id="location-own-rates"
                  checked={ownRates}
                  onCheckedChange={(on) => {
                    setOwnRates(on);
                    // The names to start with follow the province chosen above, until a rate is typed.
                    if (on && rows.every((row) => row.rate === "")) setRows(taxFormRows([], preset, country.maxLines));
                  }}
                />
              </div>
              {ownRates && (
                <>
                  <TaxRowFields offered={offered} rows={rows} onChange={setRows} />
                  <p className="text-xs text-muted-foreground">Used for new orders at this location. Leave every rate blank if no tax is charged here.</p>
                </>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" size="md" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="md" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
