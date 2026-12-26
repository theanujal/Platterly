import type { ReactNode } from "react";
import Link from "next/link";
import { Calendar, ConciergeBell, Users, Store, FileText, ArrowRight } from "lucide-react";
import { Badge, type badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardContent, CardTitle } from "@/components/ui/card";
import { StageSelect } from "./stage-select";
import type { KitchenProductionStatus } from "@/generated/prisma/enums";
import type { VariantProps } from "class-variance-authority";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { DEFAULT_TIME_ZONE, dateOnly } from "@/lib/time/timezone";
import { daysFromToday } from "@/modules/orders/event-date-rule";

export function formatDate(date: Date, locale: Locale) {
  return dateOnly(date, intlLocale(locale));
}

// Shared neutral/info/warning/success/danger legend (AJ, 2026-09-19) — Today
// and Overdue used to both render "destructive" (same red for two different
// urgency levels); Overdue is the one that's actually gone wrong.
export function priority(eventDate: Date, timeZone: string): { code: "overdue" | "today" | "tomorrow" | "inDays"; days: number; variant: NonNullable<VariantProps<typeof badgeVariants>["variant"]> } {
  const days = daysFromToday(eventDate, timeZone);
  if (days < 0) return { code: "overdue", days, variant: "danger" };
  // Same orange as "Today" on the Orders card (AJ, 2026-09-27).
  if (days === 0) return { code: "today", days, variant: "orange" };
  if (days === 1) return { code: "tomorrow", days, variant: "info" };
  return { code: "inDays", days, variant: "neutral" };
}

/** The badge text for `priority`, in the person's language. */
export function usePriorityLabel() {
  const t = useTranslations("kitchenDashboard.when");
  return (pr: ReturnType<typeof priority>) => t(pr.code, { count: pr.days });
}

/** The Menu(s) this Event Type is configured to offer — see menu-approval.ts's KITCHEN_PRODUCTION_INCLUDE comment for why this comes from the Event Type, not the individual selected items. */
export function menuName(menus: { menu: { name: string } }[], labels: { none: string; multiple: string }): string {
  const names = [...new Set(menus.map((m) => m.menu.name))];
  if (names.length === 0) return labels.none;
  return names.length === 1 ? names[0] : labels.multiple;
}

/** `menuName` with its two fixed labels in the person's language. */
export function useMenuName() {
  const t = useTranslations("kitchenDashboard.menu");
  return (menus: { menu: { name: string } }[]) => menuName(menus, { none: t("none"), multiple: t("multiple") });
}

export interface ProductionCardMenuSelection {
  id: string;
  kitchenProductionStatus: KitchenProductionStatus;
  event: {
    name: string;
    startDate: Date;
    guestCount: number | null;
    notes: string | null;
    customer: { name: string };
    eventType: { name: string; menus: { menu: { name: string } }[] };
    assignedKitchen: { name: string } | null;
  };
}

// Icon + text field, reused for the 2x2 detail grid below (AJ's reference
// screenshot, 2026-09-19) — always the same icon size/gap/color so the grid
// reads as one consistent block rather than four one-off rows.
function Field({ icon: Icon, children }: { icon: typeof Calendar; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-foreground">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      {children}
    </span>
  );
}

export function ProductionCard({ menuSelection }: { menuSelection: ProductionCardMenuSelection }) {
  const t = useTranslations("kitchenDashboard.board");
  const locale = useLocale() as Locale;
  const priorityLabel = usePriorityLabel();
  const pr = priority(menuSelection.event.startDate, useTimeZone() ?? DEFAULT_TIME_ZONE);
  const menu = useMenuName()(menuSelection.event.eventType.menus);

  return (
    // border + ring-0 (AJ, 2026-09-19) — Card's own default `ring-1
    // ring-foreground/10` was too faint to read as a real edge on this card
    // (per this document's design-doc lesson), but stacking a solid border
    // on TOP of that ring produced a doubled/mismatched edge instead — the
    // only card in the app doing that. `ring-0` removes the ring so `border
    // border-border` is the single edge treatment, matching every other
    // card's one-edge look.
    <Card className="border border-border ring-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="font-semibold">{menuSelection.event.customer.name}</CardTitle>
          <Badge variant={pr.variant}>{priorityLabel(pr)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {/* 2x2 detail grid: Event Type / Menu Name over Guests / Date, split
            by a single vertical divider — no outer box (AJ, 2026-09-19: the
            surrounding border/rounded-box read as a second nested card
            inside the card, which nothing else in the design system does;
            the divider alone is enough to separate the two columns). */}
        <div className="flex gap-4">
          <div className="flex flex-1 flex-col gap-2">
            <Field icon={Calendar}>{menuSelection.event.eventType.name}</Field>
            <Field icon={Users}>{t("guests", { count: menuSelection.event.guestCount ?? 0 })}</Field>
          </div>
          <div className="w-px shrink-0 bg-border" />
          <div className="flex flex-1 flex-col gap-2">
            <Field icon={ConciergeBell}>{menu}</Field>
            <Field icon={Calendar}>{formatDate(menuSelection.event.startDate, locale)}</Field>
          </div>
        </div>
        {menuSelection.event.assignedKitchen && (
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Store className="size-3.5 shrink-0" />
            {menuSelection.event.assignedKitchen.name}
          </span>
        )}
        {menuSelection.event.notes && (
          <p className="flex items-start gap-1.5 rounded-md border border-border bg-muted/30 p-2 text-xs">
            <FileText className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            <span>{menuSelection.event.notes}</span>
          </p>
        )}
        <div className="flex items-center justify-between gap-2 pt-1">
          {/* variant="link", not a hand-styled <Link> (AJ, 2026-09-19) —
              matches the design doc's "text-only" button exactly:
              font-semibold (the doc's button base is weight 600; Button's
              own base is only font-medium/500, so it needs the explicit
              override here), no border/background, icon trailing the label. */}
          <Button
            variant="link"
            size="sm"
            className="h-auto gap-1 p-0 font-semibold"
            render={<Link href={`/kitchen-dashboard/${menuSelection.id}`} />}
            nativeButton={false}
          >
            {t("viewDetails")}
            <ArrowRight className="size-3.5" />
          </Button>
          <StageSelect menuSelectionId={menuSelection.id} currentStage={menuSelection.kitchenProductionStatus} />
        </div>
      </CardContent>
    </Card>
  );
}

/** Delivered column's small info card (AJ, 2026-09-30): order number, customer, guests and event type — no actions. */
export function DeliveredCard({ menuSelection }: { menuSelection: ProductionCardMenuSelection & { event: { order: { orderNumber: string | null } | null } } }) {
  const { event } = menuSelection;
  const t = useTranslations("kitchenDashboard.board");
  return (
    <Card size="sm" className="border border-border ring-0">
      <CardContent className="flex items-center justify-between gap-3 text-sm">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-semibold">{event.customer.name}</span>
          <span className="truncate text-xs text-muted-foreground">
            {event.eventType.name} · {t("guests", { count: event.guestCount ?? 0 })}
          </span>
        </div>
        {event.order?.orderNumber && <Badge variant="neutral">{event.order.orderNumber}</Badge>}
      </CardContent>
    </Card>
  );
}
