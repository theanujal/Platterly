"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ImageOff, Users, UtensilsCrossed } from "lucide-react";
import { DishMarks } from "@/components/allergens/clash-summary";
import type { DishMark } from "@/modules/allergens/need-state";
import { Button } from "@/components/ui/button";
import { cookQuantity } from "@/modules/menu-approvals/kitchen-production-status";
import { cn } from "cn";
import { useTranslations } from "next-intl";
import type { MealType } from "@/generated/prisma/enums";

export interface PrepMeal {
  key: string;
  mealType: MealType;
  dateLabel: string;
  menuName: string | null;
  categories: { name: string; items: { name: string; image: string | null; guestQuantity: number; cookQuantity: number; marks?: DishMark[] }[] }[];
}

// Section header tints, cycled per category (AJ's design: orange, green, blue…).
const CATEGORY_TINTS = ["bg-tone-orange/10", "bg-success/10", "bg-info/10", "bg-tone-violet/10", "bg-tone-teal/10"];

const itemCount = (meal: PrepMeal) => meal.categories.reduce((n, c) => n + c.items.length, 0);

/**
 * The selected meal's dishes, grouped by category with guest and cook quantities.
 * Meal tabs only for a Multi Order (AJ, 2026-09-30); the previous/next arrows
 * only once it has 3 or more meals to page through.
 */
export function PrepMeals({ meals, guests, extraPercent, isMultiOrder }: { meals: PrepMeal[]; guests: number; extraPercent: number; isMultiOrder: boolean }) {
  const t = useTranslations("kitchenDashboard");
  const tMeal = useTranslations("mealType");
  const itemsLabel = (count: number) => t("prep.items", { count });
  const [selectedKey, setSelectedKey] = useState(meals[0]?.key);
  const selected = meals.find((m) => m.key === selectedKey) ?? meals[0];
  const selectedIndex = meals.indexOf(selected);
  if (!selected) return null;

  const step = (delta: number) => setSelectedKey(meals[Math.min(meals.length - 1, Math.max(0, selectedIndex + delta))].key);
  const cookGuests = cookQuantity(guests, extraPercent);
  const showArrows = meals.length >= 3;
  // At 0% extra the cook quantity is the guest quantity: show only that (#132).
  const showCook = extraPercent > 0;
  const columns = showCook ? "grid-cols-2 sm:grid-cols-[1fr_8rem_10rem]" : "grid-cols-[1fr_5rem] sm:grid-cols-[1fr_8rem]";
  // On a phone two number columns leave no room for the name, so it takes its own line above them (#163).
  const nameCell = showCook && "col-span-2 sm:col-span-1";

  return (
    <div className="flex flex-col gap-4">
      {isMultiOrder && (
      <div className="flex items-center gap-2">
        {showArrows && (
          <Button variant="outline" size="icon" aria-label={t("prep.previousMeal")} disabled={selectedIndex === 0} onClick={() => step(-1)}>
            <ChevronLeft />
          </Button>
        )}
        <div role="tablist" aria-label={t("prep.meals")} className="flex flex-1 gap-3 overflow-x-auto p-0.5">
          {meals.map((meal) => (
            <button
              key={meal.key}
              type="button"
              role="tab"
              aria-selected={meal.key === selected.key}
              onClick={() => setSelectedKey(meal.key)}
              className={cn(
                "flex min-w-40 flex-1 flex-col gap-0.5 rounded-xl border bg-card p-3 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                meal.key === selected.key ? "border-primary bg-accent/40" : "border-border hover:bg-muted",
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="font-semibold">{tMeal(meal.mealType)}</span>
                <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">{itemsLabel(itemCount(meal))}</span>
              </span>
              <span className="text-xs text-muted-foreground">{meal.dateLabel}</span>
            </button>
          ))}
        </div>
        {showArrows && (
          <Button variant="outline" size="icon" aria-label={t("prep.nextMeal")} disabled={selectedIndex === meals.length - 1} onClick={() => step(1)}>
            <ChevronRight />
          </Button>
        )}
      </div>
      )}

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4" aria-label={t("prep.mealPreparation", { meal: tMeal(selected.mealType) })}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <UtensilsCrossed className="size-6" />
            </span>
            <div>
              <h2 className="text-lg font-semibold">{tMeal(selected.mealType)}</h2>
              <p className="text-sm text-muted-foreground">
                {selected.menuName ? t("prep.toPrepareWithMenu", { items: itemsLabel(itemCount(selected)), menu: selected.menuName }) : t("prep.toPrepare", { items: itemsLabel(itemCount(selected)) })}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-secondary px-4 py-2 text-sm">
            <Users className="size-5 text-muted-foreground" />
            <div>
              <p className="font-medium">{t("board.guests", { count: guests })}</p>
              {showCook && <p className="text-xs text-muted-foreground">{t("prep.cookFor", { count: cookGuests, percent: extraPercent })}</p>}
            </div>
          </div>
        </div>

        {selected.categories.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">{t("prep.noDishesForMeal")}</p>}
        {selected.categories.map((category, index) => (
          <div key={category.name} className="overflow-hidden rounded-lg border border-border">
            <div className={cn("grid items-center gap-2 px-4 py-2.5 text-sm", columns, CATEGORY_TINTS[index % CATEGORY_TINTS.length])}>
              <span className={cn("font-semibold", nameCell)}>
                {category.name} <span className="font-normal text-muted-foreground">({itemsLabel(category.items.length)})</span>
              </span>
              <span className="text-right text-xs text-muted-foreground">{t("prep.guestQty")}</span>
              {showCook && <span className="text-right text-xs text-muted-foreground">{t("prep.cookQty", { percent: extraPercent })}</span>}
            </div>
            <ul className="divide-y divide-border">
              {category.items.map((item, i) => (
                <li key={`${item.name}-${i}`} className={cn("grid items-center gap-2 px-4 py-2 text-sm", columns)}>
                  <span className={cn("flex min-w-0 items-center gap-3", nameCell)}>
                    {item.image ? (
                      // eslint-disable-next-line @next/next/no-img-element -- catalog uploads are plain /uploads files, same as the rest of the app
                      <img src={item.image} alt="" loading="lazy" className="size-9 shrink-0 rounded-md object-cover" />
                    ) : (
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                        <ImageOff className="size-4" />
                      </span>
                    )}
                    {item.marks ? (
                      <span className="flex min-w-0 flex-col gap-1">
                        <span className="break-words">{item.name}</span>
                        <DishMarks marks={item.marks} />
                      </span>
                    ) : (
                      <span className="min-w-0 break-words sm:truncate">{item.name}</span>
                    )}
                  </span>
                  <span className="text-right">{item.guestQuantity}</span>
                  {showCook && <span className="text-right font-medium">{item.cookQuantity}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}
