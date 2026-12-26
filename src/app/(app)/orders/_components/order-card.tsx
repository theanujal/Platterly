import { createElement } from "react";
import Link from "next/link";
import { CalendarDays, Clock, CreditCard, FileText, MapPin, User, Users, type LucideProps } from "lucide-react";
import { getEventTypeIcon } from "@/lib/event-type-icons";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";
import type { listOrders } from "@/modules/orders/order";
import { formatFor } from "@/lib/money/format";
import type { KitchenMoney } from "@platterly/contract/money";
import { formatEventWhen, getGuestCount, getOrderLocation, getPaymentBreakdown, getCardCountdown, summarizeMenuApproval } from "@/modules/orders/order-card";
import { OrderCardMenu } from "./order-card-menu";
import { isOrderLocked } from "@/modules/orders/order-lock";
import { KITCHEN_STATUS_TONE, kitchenStageShown } from "@/modules/orders/order-status";
import { ORDER_KIND_ICON, ORDER_KIND_VARIANT, STATUS_ICON, STATUS_VARIANT, TONE_SURFACE, TONE_TEXT, usePaymentText } from "./order-display";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";

// Badge pads its leading edge tighter when it sees this attribute on an icon child.
const INLINE_START_ICON = { "data-icon": "inline-start" } as LucideProps;

type OrderListItem = Awaited<ReturnType<typeof listOrders>>[number];

function StatCell({ icon: Icon, caption, className, children }: { icon: typeof CalendarDays; caption: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 @sm:px-3 @sm:first:pl-0 @sm:last:pr-0", className)}>
      {/* Icons drop out when the card is narrow so the three values keep their room. */}
      <Icon className="hidden size-5 shrink-0 text-muted-foreground @sm:block" />
      <div className="flex min-w-0 flex-col items-start gap-0.5 *:max-w-full">
        <span className="text-xs text-muted-foreground">{caption}</span>
        {children}
      </div>
    </div>
  );
}

interface OrderCardProps {
  order: OrderListItem;
  /** One timestamp for the whole page so every card's countdown agrees. */
  now: Date;
  timeZone?: string;
  canEdit: boolean;
  canDelete: boolean;
  /** Amount and payment status; hidden from roles without Invoices access (the Kitchen Team). */
  showMoney?: boolean;
  /** Payment status and balance (Sensitive data: paymentDetails). */
  showPayment?: boolean;
  km: KitchenMoney;
}

/**
 * Orders grid card (AJ, 2026-09-26). The customer name is the card's link —
 * stretched over the whole card via `after:inset-0` rather than wrapping the
 * card in a `<Link>`, because the 3-dot menu is an interactive control and
 * can't be nested inside an anchor.
 */
export function OrderCard({ order, now, timeZone, canEdit, canDelete, showMoney = true, showPayment = true, km }: OrderCardProps) {
  const { money } = formatFor(km);
  const tOrder = useTranslations("orderStatus");
  const tKitchen = useTranslations("kitchenStage");
  const tKind = useTranslations("orderKind");
  const t = useTranslations("orders.card");
  const tMenu = useTranslations("orders.cardMenu");
  const locale = useLocale() as Locale;
  const { label: paymentLabel, summary: paymentSummary } = usePaymentText(money);
  const StatusIcon = STATUS_ICON[order.status];
  const OrderKindIcon = ORDER_KIND_ICON[order.orderKind];

  const total = Number(order.total);
  const payment = getPaymentBreakdown({ total, advance: Number(order.advance), paymentStatus: order.paymentStatus, status: order.status, eventEndDate: order.eventEndDate }, now, timeZone);
  // Null only once the event has ended (AJ, 2026-09-26); Today / Tomorrow still show their countdown.
  const countdown = getCardCountdown(order.eventStartDate, order.eventEndDate, order.status, now, timeZone);
  const selections = order.events.flatMap((event) => (event.menuSelection ? [event.menuSelection] : []));
  const menuApproval = summarizeMenuApproval(selections, order.status);
  const stage = kitchenStageShown(order.status, selections.map((s) => s.kitchenProductionStatus));
  const guests = getGuestCount(order);
  const location = getOrderLocation(order);
  const orderLabel = order.orderNumber ?? tMenu("fallbackOrder");

  return (
    <div data-testid="order-card" className="@container relative flex flex-1 flex-col gap-4 p-5">
      {/* Narrow cards (the 4-column grid) drop the status badge onto its own row instead of squeezing it beside the order number. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
        <span className="mr-auto text-sm font-medium whitespace-nowrap text-muted-foreground">{order.orderNumber ?? "—"}</span>
        <div className="relative z-10 order-2 @sm:order-3">
          <OrderCardMenu orderId={order.id} orderLabel={orderLabel} customerName={order.customer.name} canEdit={canEdit} canDelete={canDelete && !isOrderLocked(order.status)} />
        </div>
        <div className="order-3 basis-full @sm:order-2 @sm:basis-auto">
          <Badge variant={STATUS_VARIANT[order.status]}>
            <StatusIcon data-icon="inline-start" />
            {tOrder(order.status)}
          </Badge>
          {stage && <span className={cn("mt-0.5 block text-xs font-medium", TONE_TEXT[KITCHEN_STATUS_TONE[stage]])} data-testid="order-kitchen-stage">{tKitchen(stage)}</span>}
        </div>
      </div>

      <div className="flex items-center gap-3 @sm:gap-4">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary @sm:size-14">
          <User className="size-5 @sm:size-6" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={`/orders/${order.id}`}
            className="truncate text-base font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
          >
            {order.customer.name}
          </Link>
          {location && (
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-4 shrink-0" />
              <span className="truncate">{location}</span>
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant={ORDER_KIND_VARIANT[order.orderKind]}>
          <OrderKindIcon data-icon="inline-start" />
          {tKind(order.orderKind)}
        </Badge>
        {order.eventType && (
          <Badge variant="outline">
            {/* createElement, not a local `<Icon />`: the icon is looked up by name at runtime, which react-hooks/static-components reads as a component created during render. */}
            {createElement(getEventTypeIcon(order.eventType.icon), INLINE_START_ICON)}
            {order.eventType.name}
          </Badge>
        )}
      </div>

      {/* Wide: three columns, Event Date widest (a multi-day range is the longest value). Narrow: Event Date on its own row, Guests and countdown below. */}
      <div
        className={cn(
          "grid grid-cols-2 items-center gap-x-3 gap-y-3 @sm:gap-x-0 @sm:divide-x @sm:divide-border",
          countdown ? "@sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)]" : "@sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]",
        )}
      >
        <StatCell icon={CalendarDays} caption={t("eventDate")} className="col-span-2 @sm:col-span-1">
          <span className="text-sm font-semibold">{formatEventWhen(order.eventStartDate, order.eventEndDate, now, timeZone, locale, { today: t("today"), tomorrow: t("tomorrow") })}</span>
        </StatCell>
        <StatCell icon={Users} caption={t("guests")}>
          <span className="text-sm font-semibold">
            {guests ? guests : "—"}
            {/* The unit only shows when the card is wide enough — the caption already says "Guests". */}
            {guests ? <span className="hidden @lg:inline"> {t("guestUnit", { count: guests })}</span> : null}
          </span>
        </StatCell>
        {countdown && (
          <StatCell icon={Clock} caption={countdown.kind === "days" ? t("countdown.startsIn") : t("countdown.event")}>
            <Badge variant={countdown.tone}>{countdown.kind === "days" ? t("countdown.days", { count: countdown.days }) : t(`countdown.${countdown.kind}`)}</Badge>
          </StatCell>
        )}
      </div>

      {menuApproval && (
        <div className={cn("flex items-start gap-3 rounded-lg p-3", TONE_SURFACE[menuApproval.tone])}>
          <FileText className="mt-0.5 hidden size-5 shrink-0 @sm:block" />
          <div className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold">{t(`menuApproval.${menuApproval.status}.title`)}</span>
            <span className="text-xs text-muted-foreground @sm:text-sm">{t(`menuApproval.${menuApproval.status}.detail`)}</span>
          </div>
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3 border-t border-border pt-4 @sm:flex-row @sm:items-end @sm:justify-between">
        {showMoney && (
          <>
            <div className="flex flex-col gap-0.5">
              <span className="text-xs text-muted-foreground">{t("orderAmount")}</span>
              <span className="text-xl font-bold">{money(total, "auto")}</span>
            </div>
            {showPayment && (
              <div className="flex flex-col items-start gap-1.5 @sm:items-end @sm:text-right">
                <Badge variant={payment.tone}>
                  <CreditCard data-icon="inline-start" />
                  {paymentLabel(payment)}
                </Badge>
                <span className="text-xs text-muted-foreground">{paymentSummary(payment)}</span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
