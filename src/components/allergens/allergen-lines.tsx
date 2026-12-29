import { useTranslations } from "next-intl";
import type { Allergen } from "@platterly/contract/allergens";
import { cn } from "cn";
import type { ShownAllergens } from "@/modules/allergens/dish-state";

/**
 * What a customer reads about one dish or add-on (worldwide W6b), the same on the storefront, the approval page and the quotation page.
 * Nothing at all for a kitchen that does not track allergens. It never says a dish is free from something: an empty list is the kitchen's
 * declaration, and an unconfirmed one asks the guest to ask. Spans, so it also fits inside a button.
 */
export function AllergenLines({ shown, kitchen, className }: { shown: ShownAllergens; kitchen: string; className?: string }) {
  // Checked before the texts are read: a page without allergens does not carry them.
  return shown.allergens === undefined ? null : <Lines allergens={shown.allergens} labels={shown.labels ?? []} kitchen={kitchen} className={className} />;
}

function Lines({ allergens, labels, kitchen, className }: Required<ShownAllergens> & { kitchen: string; className?: string }) {
  const t = useTranslations("allergens");
  const names = (codes: readonly Allergen[]) => codes.map((code) => t(`names.${code}`)).join(", ");
  const empty = allergens !== null && allergens.contains.length + allergens.mayContain.length === 0;
  return (
    <span className={cn("flex min-w-0 flex-col gap-0.5 text-xs font-normal break-words text-muted-foreground", className)} data-testid="allergen-lines">
      {allergens === null && <span>{t("customer.notConfirmed", { kitchen })}</span>}
      {empty && <span>{t("customer.none", { kitchen })}</span>}
      {allergens !== null && allergens.contains.length > 0 && <span className="font-medium text-foreground">{`${t("contains")}: ${names(allergens.contains)}`}</span>}
      {allergens !== null && allergens.mayContain.length > 0 && <span>{`${t("mayContain")}: ${names(allergens.mayContain)}`}</span>}
      {labels.length > 0 && <span>{t("customer.marked", { labels: labels.map((label) => t(`diets.${label}`)).join(", "), kitchen })}</span>}
    </span>
  );
}

/** Who the allergen information comes from. Once per card or window that shows any. */
export function AllergenNote({ kitchen, className }: { kitchen: string; className?: string }) {
  const t = useTranslations("allergens");
  return <p className={cn("text-xs text-muted-foreground", className)}>{t("customer.provided", { kitchen })}</p>;
}
