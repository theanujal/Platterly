import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { number, type KitchenMoney } from "@platterly/contract/money";
import type { MealType } from "@/generated/prisma/enums";
import { UtensilsCrossed } from "lucide-react";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/** Guests to cook for today, by meal. The bar is each meal's share of the day. */
export async function KitchenWorkloadCard({ rows, total, km }: { rows: { meal: string; mealType: MealType; guests: number }[]; total: number; km: KitchenMoney }) {
  const t = await getTranslations("dashboard.kitchenWorkload");
  const tMeal = await getTranslations("mealType");
  return (
    <Card className="h-full">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <UtensilsCrossed className="size-4" />
          </div>
          <CardTitle className="text-lg">{t("title")}</CardTitle>
        </div>
        <CardAction>
          <span className="text-sm font-semibold">{t("guestsTotal", { count: number(total, km.locale) })}</span>
        </CardAction>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-8 text-center">
            <p className="text-sm font-medium">{t("nothing")}</p>
            <Link href="/kitchen-dashboard" className="text-xs font-medium text-primary hover:underline">{t("open")}</Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-4">
            {rows.map((row) => {
              const percent = total === 0 ? 0 : Math.round((row.guests / total) * 100);
              return (
                <li key={row.meal} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3 text-sm">
                  <span className="font-medium">{tMeal(row.mealType)}</span>
                  <span className="flex flex-col gap-1">
                    <span className="text-xs text-muted-foreground">{t("guests", { count: row.guests })}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={t("share", { meal: tMeal(row.mealType) })} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
                      <span className="block h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                    </span>
                  </span>
                  <span className="w-10 text-right text-xs text-muted-foreground">{percent}%</span>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
