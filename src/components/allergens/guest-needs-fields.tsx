"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { ALLERGENS, DIETS, type Allergen } from "@platterly/contract/allergens";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EMPTY_NEED, MAX_NEEDS, MAX_NEED_TEXT, type NeedRow } from "@/modules/allergens/need-state";

/** The guests' needs of an order or a quotation (W6b): what, for how many guests, and a short note. `offered` is the country's own list, from `useAllergens()`. */
export function GuestNeedsFields({ offered, rows, onChange, disabled }: { offered: readonly Allergen[]; rows: NeedRow[]; onChange: (rows: NeedRow[]) => void; disabled?: boolean }) {
  const t = useTranslations("allergens");
  const allergies = [...offered, ...ALLERGENS.filter((code) => !offered.includes(code))].map((code) => ({ value: `ALLERGY:${code}`, label: t("needs.allergy", { name: t(`names.${code}`) }) }));
  const diets = DIETS.map((code) => ({ value: `DIET:${code}`, label: t(`diets.${code}`) }));
  const other = { value: "OTHER", label: t("needs.other") };
  const set = (index: number, patch: Partial<NeedRow>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  return (
    <div className="flex flex-col gap-3" data-testid="guest-needs">
      <p className="text-xs text-muted-foreground">{t("needs.hint")}</p>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("needs.empty")}</p>}
      {rows.map((row, index) => (
        <div key={index} className="grid grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2 border-b border-border pb-3 sm:grid-cols-[minmax(0,1fr)_5rem_minmax(0,1fr)_auto] sm:border-0 sm:pb-0">
          <Select items={Object.fromEntries([...allergies, ...diets, other].map((o) => [o.value, o.label]))} value={row.what || null} onValueChange={(what) => set(index, { what: what ?? "" })} disabled={disabled}>
            <SelectTrigger className="w-full min-w-0" aria-label={t("needs.need")}>
              <SelectValue placeholder={t("needs.choose")} />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>{t("needs.allergies")}</SelectLabel>
                {allergies.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectGroup>
                <SelectLabel>{t("needs.dietGroup")}</SelectLabel>
                {diets.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectGroup>
              <SelectItem value={other.value}>{other.label}</SelectItem>
            </SelectContent>
          </Select>
          <Input type="number" inputMode="numeric" min={1} aria-label={t("needs.guests")} placeholder={t("needs.guests")} value={row.guests} disabled={disabled} onChange={(e) => set(index, { guests: e.target.value })} />
          {!disabled && (
            <Button type="button" variant="ghost" size="icon" className="sm:order-last" aria-label={t("needs.remove")} onClick={() => onChange(rows.filter((_, i) => i !== index))}>
              <Trash2 />
            </Button>
          )}
          <Input
            className="col-span-full sm:col-span-1"
            maxLength={MAX_NEED_TEXT}
            aria-label={t(row.what === "OTHER" ? "needs.otherText" : "needs.note")}
            placeholder={t(row.what === "OTHER" ? "needs.otherText" : "needs.note")}
            value={row.text}
            disabled={disabled}
            onChange={(e) => set(index, { text: e.target.value })}
          />
        </div>
      ))}
      {!disabled && rows.length < MAX_NEEDS && (
        <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => onChange([...rows, EMPTY_NEED])}>
          <Plus /> {t("needs.add")}
        </Button>
      )}
    </div>
  );
}
