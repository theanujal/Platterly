"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useSensitive } from "@/components/sensitive-access";
import { Boxes, BellRing, CalendarDays, MapPin } from "lucide-react";
import { DrawerForm, useIsDirty } from "@/components/catalog/form-drawer";
import { IconInput } from "@/components/ui/icon-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyIcon } from "@/components/ui/money-icon";
import { Switch } from "@/components/ui/switch";
import { defaultTracksExpiry } from "@/modules/purchasing/receipt-rules";
import { Textarea } from "@/components/ui/textarea";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORY_OPTIONS, COUNTED_UNITS, lowStockError, lowStockStep } from "@/modules/inventory/options";
import { unitsOffered } from "@platterly/contract/units";
import { useUnits } from "@/lib/units/use-units";
import { useAllergens } from "@/lib/allergens/use-allergens";
import { AllergenPicker } from "@/components/allergens/allergen-picker";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { AllergenSet } from "@platterly/contract/allergens";
import type { ActionResult } from "../actions";
import { categoryLabel, unitLabel } from "../inventory-labels";

export interface InventoryFormValues {
  name: string;
  category: string;
  description: string;
  unit: string;
  lowStockThreshold: string;
  costPerUnit: string;
  storageLocation: string;
  /** Empty string = no supplier. */
  supplierId: string;
  /** Chunk 23: empty string = shared by every location. */
  kitchenId: string;
  expiryDate: string;
  /** New batches of this item must carry an expiry date. */
  tracksExpiry: boolean;
  imageUrl: string | null;
  /** Kitchens abroad only (W5): what 1 cup or 1 tbsp of this weighs in grams; empty = not known. */
  cupWeightGrams: string;
  cupWeightPer: string;
  /** Null = nobody checked this item yet (W6b). */
  allergens: AllergenSet | null;
  /** What Platterly's library suggests for an item with this name. Only shown while nobody checked it, and never saved by itself. */
  suggestedAllergens?: AllergenSet;
}

export const EMPTY_INVENTORY_VALUES: InventoryFormValues = {
  name: "",
  category: "",
  description: "",
  unit: "",
  lowStockThreshold: "",
  costPerUnit: "",
  storageLocation: "",
  supplierId: "",
  kitchenId: "",
  expiryDate: "",
  tracksExpiry: false,
  imageUrl: null,
  cupWeightGrams: "",
  cupWeightPer: "cup",
  allergens: null,
};

interface InventoryFormProps {
  initialValues?: Partial<InventoryFormValues>;
  /** The New Inventory Item form is short: cost, supplier, expiry and opening stock are not asked at creation (stock only ever changes through a Stock In/Out/Adjustment entry; cost and supplier come from Purchasing or the Edit form). */
  creating?: boolean;
  /** The item is used, so its unit cannot change (kitchens abroad only). */
  unitLocked?: boolean;
  suppliers: { id: string; name: string }[];
  /** Null while multiple locations are off; the field is then hidden and not sent. */
  locations?: { id: string; name: string }[] | null;
  onSubmit: (formData: FormData) => Promise<ActionResult>;
  /** `id` is the new item's id after a create. */
  onSuccess: (id?: string) => void;
  submitLabel: string;
  onCancel: () => void;
}

export function InventoryForm({ initialValues, creating, unitLocked, suppliers, locations, onSubmit, onSuccess, submitLabel, onCancel }: InventoryFormProps) {
  const showCost = useSensitive().supplierCosts;
  const [values, setValues] = useState<InventoryFormValues>({ ...EMPTY_INVENTORY_VALUES, ...initialValues });
  const [image, setImage] = useState<File | null>(null);
  // Until the person flips the switch themselves, it follows the category (the category only supplies a default).
  const [expiryTouched, setExpiryTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty({ values, image: image?.name ?? null });
  const t = useTranslations("inventory.form");
  const tUnit = useTranslations("stockUnit");
  const tCategory = useTranslations("inventoryCategory");
  const kitchenUnits = useUnits();
  const countryAllergens = useAllergens();
  const tAllergens = useTranslations("allergens");
  const checkedNone = values.allergens !== null && values.allergens.contains.length + values.allergens.mayContain.length === 0;
  // The suggestion was looked up for the saved name.
  const suggestion = values.allergens === null && values.name === initialValues?.name ? values.suggestedAllergens : undefined;
  // An item saved before the unit was a dropdown may hold a unit that is not on the list: keep it selectable, as the category does.
  const offered = unitsOffered(kitchenUnits);
  const units = initialValues?.unit && !offered.includes(initialValues.unit) ? [initialValues.unit, ...offered] : offered;
  const abroad = kitchenUnits.countryCode !== "IN";
  const showCupWeight = abroad && values.unit !== "" && !COUNTED_UNITS.includes(values.unit);

  function setField<K extends keyof InventoryFormValues>(key: K, value: InventoryFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    // Opened inside another form's drawer (a portal), a submit would otherwise bubble up to that form too.
    event.stopPropagation();
    setError(null);
    if (creating) {
      if (!values.name.trim()) return setError(t("errors.nameRequired"));
      if (!values.category) return setError(t("errors.categoryRequired"));
      if (!values.unit) return setError(t("errors.unitRequired"));
    }
    const lowStockProblem = lowStockError(values.unit, values.lowStockThreshold);
    if (creating && lowStockProblem) return setError(lowStockProblem);
    setPending(true);

    const formData = new FormData();
    formData.set("name", values.name);
    formData.set("category", values.category);
    formData.set("description", values.description);
    formData.set("unit", values.unit);
    formData.set("lowStockThreshold", values.lowStockThreshold);
    formData.set("tracksExpiry", String(values.tracksExpiry));
    formData.set("storageLocation", values.storageLocation);
    if (!creating) {
      formData.set("costPerUnit", values.costPerUnit);
      formData.set("supplierId", values.supplierId);
      formData.set("expiryDate", values.expiryDate);
    }
    if (abroad) {
      formData.set("cupWeightGrams", showCupWeight ? values.cupWeightGrams : "");
      formData.set("cupWeightPer", values.cupWeightPer);
    }
    if (countryAllergens) formData.set("allergens", values.allergens ? JSON.stringify(values.allergens) : "");
    if (locations) formData.set("kitchenId", values.kitchenId);
    if (image) formData.set("image", image);
    else if (!values.imageUrl) formData.set("removeImage", "true");

    const result = await onSubmit(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSuccess(result.id);
  }

  return (
    <DrawerForm dirty={dirty} onSubmit={handleSubmit} error={error} pending={pending} submitLabel={submitLabel} onCancel={onCancel}>
      {/* Field order per AJ's spec, 2026-09-19: Image; Name | Category;
          Description; Unit | Opening Stock; Low Stock Alert | Expiry Date;
          Cost Per Unit | Storage Location; Supplier Name | Supplier
          Contact. Opening Stock only exists at creation — an empty spacer
          div holds its grid slot in Edit mode so every other pair still
          lines up exactly the same as in Add. */}
      <div className="grid grid-cols-2 gap-4">
        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="inv-image">{t("image")}</Label>
          <ImageDropzone id="inv-image" value={values.imageUrl} onFileSelect={setImage} onRemove={() => setField("imageUrl", null)} maxSizeMB={4} />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-name">{t("name")}</Label>
          <IconInput icon={Boxes} id="inv-name" required value={values.name} onChange={(e) => setField("name", e.target.value)} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-category">{t("category")}</Label>
          {/* An item saved before this was a dropdown may hold a free-typed category — keep it selectable rather than blanking it. */}
          {(() => {
            const options = values.category && !CATEGORY_OPTIONS.includes(values.category) ? [values.category, ...CATEGORY_OPTIONS] : CATEGORY_OPTIONS;
            return (
              // Shown in the person's language; the value saved stays the English category (decision 3).
              <Select items={Object.fromEntries(options.map((c) => [c, categoryLabel(tCategory, c)]))} value={values.category} onValueChange={(v) => {
                setField("category", v ?? "");
                if (creating && !expiryTouched) setField("tracksExpiry", defaultTracksExpiry(v ?? ""));
              }}>
                <SelectTrigger id="inv-category" className="w-full">
                  <SelectValue placeholder={t("categoryPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {options.map((option) => (
                    <SelectItem key={option} value={option}>
                      {categoryLabel(tCategory, option)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          })()}
        </div>

        <div className="col-span-2 flex flex-col gap-1.5">
          <Label htmlFor="inv-description">{t("description")}</Label>
          <Textarea id="inv-description" value={values.description} onChange={(e) => setField("description", e.target.value)} />
        </div>

        <div className="col-span-2 flex items-center justify-between gap-4 rounded-lg border border-border px-4 py-3">
          <div>
            <Label htmlFor="inv-tracks-expiry">{t("tracksExpiry")}</Label>
            <p className="text-xs text-muted-foreground">{t("tracksExpiryHint")}</p>
          </div>
          <Switch
            id="inv-tracks-expiry"
            checked={values.tracksExpiry}
            onCheckedChange={(checked) => {
              setExpiryTouched(true);
              setField("tracksExpiry", checked);
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-unit">{t("unit")}</Label>
          <Select items={Object.fromEntries(units.map((u) => [u, unitLabel(tUnit, u)]))} value={values.unit} disabled={unitLocked} onValueChange={(v) => setField("unit", v ?? "")}>
            <SelectTrigger id="inv-unit" className="w-full" aria-describedby={unitLocked ? "inv-unit-locked" : undefined}>
              <SelectValue placeholder={t("unitPlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              {units.map((unit) => (
                <SelectItem key={unit} value={unit}>
                  {unitLabel(tUnit, unit)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {unitLocked && (
            <p id="inv-unit-locked" className="text-xs text-muted-foreground">
              {t("unitLocked")}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-low-stock">{t("lowStock")}</Label>
          <IconInput
            icon={BellRing}
            id="inv-low-stock"
            type="number"
            step={creating ? lowStockStep(values.unit) : "0.01"}
            min="0"
            value={values.lowStockThreshold}
            onChange={(e) => setField("lowStockThreshold", e.target.value)}
          />
        </div>
        {showCupWeight && (
          <div className="col-span-2 flex flex-col gap-1.5">
            <Label htmlFor="inv-cup-weight">{t("cupWeight")}</Label>
            <div className="flex items-center gap-2 text-sm">
              <span>1</span>
              <Select items={{ cup: tUnit("cup"), tbsp: tUnit("tbsp") }} value={values.cupWeightPer} onValueChange={(v) => setField("cupWeightPer", v ?? "cup")}>
                <SelectTrigger aria-label={t("cupWeightPer")} className="w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="cup">{tUnit("cup")}</SelectItem>
                  <SelectItem value="tbsp">{tUnit("tbsp")}</SelectItem>
                </SelectContent>
              </Select>
              <span>=</span>
              <Input
                id="inv-cup-weight"
                type="number"
                step="0.001"
                min="0.001"
                className="min-w-0 flex-1"
                aria-describedby="inv-cup-weight-hint"
                value={values.cupWeightGrams}
                onChange={(e) => setField("cupWeightGrams", e.target.value)}
              />
              <span>g</span>
            </div>
            <p id="inv-cup-weight-hint" className="text-xs text-muted-foreground">
              {t("cupWeightHint")}
            </p>
          </div>
        )}
        {!creating && (
          <>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-expiry">{t("expiry")}</Label>
          <IconInput icon={CalendarDays} id="inv-expiry" type="date" value={values.expiryDate} onChange={(e) => setField("expiryDate", e.target.value)} />
        </div>

        {showCost && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="inv-cost">{t("cost")}</Label>
            <IconInput
              icon={MoneyIcon}
              id="inv-cost"
              type="number"
              step="0.01"
              min="0"
              value={values.costPerUnit}
              onChange={(e) => setField("costPerUnit", e.target.value)}
            />
          </div>
        )}
          </>
        )}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-location">{t("storage")}</Label>
          <IconInput icon={MapPin} id="inv-location" value={values.storageLocation} onChange={(e) => setField("storageLocation", e.target.value)} />
        </div>

        {locations && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="inv-kitchen">{t("location")}</Label>
            <Select
              items={{ all: t("allLocations"), ...Object.fromEntries(locations.map((l) => [l.id, l.name])) }}
              value={values.kitchenId || "all"}
              onValueChange={(v) => setField("kitchenId", !v || v === "all" ? "" : v)}
            >
              <SelectTrigger id="inv-kitchen" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("allLocations")}</SelectItem>
                {locations.map((l) => (
                  <SelectItem key={l.id} value={l.id}>
                    {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {!creating && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="inv-supplier">{t("supplier")}</Label>
          <Select
            items={{ none: t("noSupplier"), ...Object.fromEntries(suppliers.map((s) => [s.id, s.name])) }}
            value={values.supplierId || "none"}
            onValueChange={(v) => setField("supplierId", !v || v === "none" ? "" : v)}
          >
            <SelectTrigger id="inv-supplier" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">{t("noSupplier")}</SelectItem>
              {suppliers.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        )}

        {countryAllergens && (
          <fieldset className="col-span-2 flex flex-col gap-3 rounded-lg border border-border px-4 py-3">
            <legend className="px-1 text-sm font-medium">{tAllergens("title")}</legend>
            {suggestion && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-info/10 p-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{tAllergens("suggestion")}</p>
                  {(["contains", "mayContain"] as const).map((key) => suggestion[key].length > 0 && <p key={key}>{tAllergens(key)}: {suggestion[key].map((code) => tAllergens(`names.${code}`)).join(", ")}</p>)}
                </div>
                <Button type="button" variant="outline" size="sm" onClick={() => setField("allergens", suggestion)}>{tAllergens("accept")}</Button>
              </div>
            )}
            {/* Taking the last one away means "not checked" again: only the tick below says it contains none. */}
            <AllergenPicker
              offered={countryAllergens}
              value={values.allergens ?? { contains: [], mayContain: [] }}
              onChange={(next) => setField("allergens", next.contains.length + next.mayContain.length === 0 ? null : next)}
            />
            <label htmlFor="inv-allergens-none" className="flex items-start gap-2 text-sm">
              <Checkbox id="inv-allergens-none" className="mt-0.5" checked={checkedNone} onCheckedChange={(checked) => setField("allergens", checked === true ? { contains: [], mayContain: [] } : null)} />
              <span>{tAllergens("checkedNone")}</span>
            </label>
            {values.allergens === null && <p className="text-xs text-muted-foreground">{tAllergens("notChecked")}</p>}
          </fieldset>
        )}
      </div>

    </DrawerForm>
  );
}
