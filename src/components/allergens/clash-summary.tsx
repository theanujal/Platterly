import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { Translate } from "@/lib/errors";
import { needText, type DishMark, type NeedSummary } from "@/modules/allergens/need-state";

/** What the kitchen reads about its guests' needs (W6b): one entry per need, with the dishes that clash or, for a diet, the dishes that suit. */
export function ClashSummary({ summaries, changed }: { summaries: readonly NeedSummary[]; changed?: string | null }) {
  const t = useTranslations("allergens");
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-warning/40 bg-warning/5 p-4 text-sm" aria-label={t("needs.title")} data-testid="clash-summary">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="flex items-center gap-2 font-semibold">
          <TriangleAlert className="size-4 text-warning" />
          {t("needs.title")}
        </h2>
        {changed && <span className="text-xs text-muted-foreground">{t("needs.changed", { when: changed })}</span>}
      </div>
      <ul className="flex flex-col gap-3">
        {summaries.map((summary, index) => {
          const { title, lines } = needText(summary, t as unknown as Translate);
          return (
            <li key={index} className="flex min-w-0 flex-col gap-0.5 break-words">
              <span className="font-medium">{title}</span>
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The marks beside one dish: always words, never colour alone. */
export function DishMarks({ marks }: { marks: readonly DishMark[] }) {
  const t = useTranslations("allergens");
  return (
    <span className="flex flex-wrap gap-1">
      {marks.map(({ code, clash }, index) => (
        <Badge key={index} variant={clash === "CONTAINS" ? "danger" : "warning"} className="h-auto whitespace-normal">
          {t(`needs.marks.${clash}`, { name: t(`names.${code}`) })}
        </Badge>
      ))}
    </span>
  );
}
