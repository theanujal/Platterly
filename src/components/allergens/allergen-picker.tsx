"use client";

import { useTranslations } from "next-intl";
import { ALLERGENS, type Allergen, type AllergenSet } from "@platterly/contract/allergens";
import { MultiSelect } from "@/components/ui/multi-select";

/** "Contains" and "May contain" (W6b). `offered` is the country's own list; every other allergen comes after it, under its own heading. */
export function AllergenPicker({ offered, value, onChange }: { offered: readonly Allergen[]; value: AllergenSet; onChange: (value: AllergenSet) => void }) {
  const t = useTranslations("allergens");
  const options = [
    ...offered.map((code) => ({ value: code, label: t(`names.${code}`), group: t("common") })),
    ...ALLERGENS.filter((code) => !offered.includes(code)).map((code) => ({ value: code, label: t(`names.${code}`), group: t("other") })),
  ];
  // One allergen is in one list only: picking it in one takes it out of the other.
  const set = (key: keyof AllergenSet, picked: string[]) => {
    const other = key === "contains" ? "mayContain" : "contains";
    onChange({ ...value, [key]: picked as Allergen[], [other]: value[other].filter((code) => !picked.includes(code)) });
  };

  return (
    <div className="flex flex-col gap-3">
      {(["contains", "mayContain"] as const).map((key) => (
        <div key={key} className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">{t(key)}</span>
          <MultiSelect
            options={options}
            value={value[key]}
            onValueChange={(picked) => set(key, picked)}
            maxChips={Infinity}
            placeholder={t("choose")}
            searchPlaceholder={t("search")}
            emptyLabel={t("noMatch")}
            aria-label={t(key)}
          />
        </div>
      ))}
    </div>
  );
}
