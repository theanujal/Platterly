import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

/** For the kitchen, on the order: dishes whose allergens are no longer what the customer approved (worldwide W6b, decision 9). Nothing is sent by itself. */
export function AllergenChangeNotice({ names }: { names: readonly string[] }) {
  const t = useTranslations("allergens");
  if (names.length === 0) return null;
  return (
    <div role="status" className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm text-warning" data-testid="allergen-change-notice">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <p className="min-w-0 break-words">
        <span className="font-medium">{t("customer.changed", { names: names.join(", ") })}</span>
        <span className="block">{t("customer.changedHint")}</span>
      </p>
    </div>
  );
}
