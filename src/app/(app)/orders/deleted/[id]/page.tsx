import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Info, ReceiptText, StickyNote, Users, UtensilsCrossed, Wallet } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { hasPermission, requireActiveOrganization, requirePermission, sensitiveAccess } from "@/lib/auth/require-session";
import { intlLocale } from "@/lib/format/locale";
import { formatFor } from "@/lib/money/format";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { dateOnly, instant, sameDateOnly } from "@/lib/time/timezone";
import { storedGuestNeeds } from "@/modules/allergens/guest-needs";
import { needRows } from "@/modules/allergens/need-state";
import { getActiveLocation, myHeldLocation } from "@/modules/locations/active-location";
import { getDeletedOrder } from "@/modules/orders/deleted-orders";
import { formatDateRange } from "@/modules/orders/order-card";
import { orderTaxOf } from "@/modules/orders/order-tax";
import { FormSection, SummaryCard, SummaryRow } from "../../_components/order-form-parts";
import { GuestNeedsCard } from "../../[id]/_components/guest-needs-card";
import { OrderStatusCard } from "../../[id]/_components/order-status-card";
import { OrderSummaryCard } from "../../[id]/_components/order-summary-card";
import { RecallOrderButton } from "../_components/recall-order-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("orders.deleted");
  return { title: `${t("title")} — Caterly`, robots: { index: false, follow: false } };
}

/** One deleted order, read-only (#220). Prices need the order-prices right and expenses the expenses right, as on a live order. */
export default async function DeletedOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ orders: ["delete"] }, organizationId);
  const order = await getDeletedOrder(organizationId, id, await myHeldLocation(organizationId, session.user.id));
  if (!order) notFound();
  const [t, tDetail, tKind, tMeal, tDuty, tCategory, tNav, locale, km, timeZone, prices, canViewExpenses, active] = await Promise.all([
    getTranslations("orders.deleted"),
    getTranslations("orders.detail"),
    getTranslations("orderKind"),
    getTranslations("mealType"),
    getTranslations("staffDuty"),
    getTranslations("expenseCategory"),
    getTranslations("shell.nav"),
    getLocale() as Promise<Locale>,
    getKitchenMoney(organizationId),
    getTenantTimeZone(organizationId),
    sensitiveAccess(organizationId),
    hasPermission({ expenses: ["view"] }, organizationId),
    getActiveLocation(organizationId, session.user.id),
  ]);
  const { money } = formatFor(km);
  const title = order.orderNumber ?? tDetail("fallbackTitle");
  const deletedOn = instant(order.deletedAt!, timeZone, intlLocale(locale));
  const needs = needRows(storedGuestNeeds(order.guestNeeds));
  const staff = order.events.flatMap((event) => event.staffCounts).filter((s) => s.count > 0);
  const [subtotal, discount, taxTotal, total] = [order.subtotal, order.discount, order.taxTotal, order.total].map(Number);
  // Transport, other and custom charges together: what the total holds beyond the subtotal, the discount and the tax.
  const extras = Math.round((total - taxTotal - subtotal + discount) * 100) / 100;
  const notes = [
    { label: t("notes"), text: order.notes },
    { label: t("kitchenNotes"), text: order.kitchenNotes },
  ].filter((note) => note.text?.trim());

  return (
    <div className="flex flex-col gap-6 p-6 md:p-8" data-testid="deleted-order">
      <PageBreadcrumb items={[{ label: tNav("orders"), href: "/orders" }, { label: t("title"), href: "/orders/deleted" }, { label: title }]} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="text-muted-foreground">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="text-base font-medium">{tDetail("orderFor", { customer: order.customer.name })}</p>
        </div>
        <RecallOrderButton orderId={order.id} orderLabel={title} severalDays={!sameDateOnly(order.eventStartDate, order.eventEndDate)} />
      </div>
      <div role="status" className="flex items-start gap-3 rounded-xl border border-border bg-muted p-4 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p>{order.deletedByName ? t("banner", { date: deletedOn, name: order.deletedByName }) : t("bannerNoName", { date: deletedOn })}</p>
      </div>

      {/* Grey on purpose: nothing below is live. */}
      <div className="grid grid-cols-1 items-start gap-4 grayscale lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex min-w-0 flex-col gap-4">
          <FormSection icon={UtensilsCrossed} title={t("meals")}>
            {order.mealPlanEntries.length === 0 && <p className="text-sm text-muted-foreground">{t("noMeals")}</p>}
            {order.mealPlanEntries.map((meal) => (
              <div key={meal.id} className="flex flex-col gap-1 border-t border-border pt-3 text-sm first:border-0 first:pt-0">
                <p className="font-medium">
                  {dateOnly(meal.date, intlLocale(locale))} · {tMeal(meal.mealType)}
                  {meal.menu && ` · ${meal.menu.name}`}
                </p>
                {meal.items.length > 0 && <p className="text-muted-foreground">{meal.items.map((item) => item.name).join(", ")}</p>}
              </div>
            ))}
            {order.items.length > 0 && <p className="text-sm text-muted-foreground">{order.items.map((item) => item.name).join(", ")}</p>}
          </FormSection>
          {needs.length > 0 && <GuestNeedsCard orderId={order.id} initial={needs} changed={null} readOnly />}
          {notes.length > 0 && (
            <FormSection icon={StickyNote} title={t("notes")}>
              {notes.map((note) => (
                <div key={note.label} className="text-sm">
                  <p className="font-medium">{note.label}</p>
                  <p className="break-words whitespace-pre-wrap text-muted-foreground">{note.text}</p>
                </div>
              ))}
            </FormSection>
          )}
          {canViewExpenses && order.expenses.length > 0 && (
            <FormSection icon={Wallet} title={t("expenses")}>
              {order.expenses.map((expense) => (
                <div key={expense.id} className="flex items-start justify-between gap-3 text-sm">
                  <span className="min-w-0 text-muted-foreground">
                    {dateOnly(expense.spentAt, intlLocale(locale))} · {tCategory(expense.category)}
                    {expense.supplierName && ` · ${expense.supplierName}`}
                  </span>
                  <span className="font-medium whitespace-nowrap">{money(Number(expense.amount))}</span>
                </div>
              ))}
            </FormSection>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <OrderStatusCard orderId={order.id} status={order.status} hint={t("statusHint")} history={order.history} canChange={false} />
          <OrderSummaryCard
            orderNumber={order.orderNumber}
            status={order.status}
            assignedKitchen={order.events[0]?.assignedKitchen?.name ?? null}
            showKitchen={active.enabled}
            createdAt={order.createdAt}
            updatedAt={order.updatedAt}
            customer={order.customer.name}
            orderType={tKind(order.orderKind)}
            eventType={order.eventType?.name ?? null}
            eventDate={formatDateRange(order.eventStartDate, order.eventEndDate, locale)}
            venue={order.venue}
            guests={{ total: order.totalParticipants ?? 0, adults: order.adultCount ?? 0, below5: order.childBelow5Count ?? 0, from5to10: order.child5To10Count ?? 0 }}
          />
          {prices.orderPrices && (
            <SummaryCard icon={ReceiptText} title={t("amounts")}>
              <SummaryRow label={t("subtotal")}>{money(subtotal)}</SummaryRow>
              {discount > 0 && <SummaryRow label={t("discount")}>{`−${money(discount)}`}</SummaryRow>}
              {extras > 0 && <SummaryRow label={t("extras")}>{money(extras)}</SummaryRow>}
              {orderTaxOf(order).map((line) => (
                <SummaryRow key={line.name} label={`${line.name} ${line.rate}%`}>{money(line.amount)}</SummaryRow>
              ))}
              <SummaryRow label={t("total")}>{money(total)}</SummaryRow>
            </SummaryCard>
          )}
          {staff.length > 0 && (
            <SummaryCard icon={Users} title={t("staff")}>
              {staff.map((s) => (
                <SummaryRow key={s.duty} label={tDuty(s.duty)}>{s.count}</SummaryRow>
              ))}
            </SummaryCard>
          )}
        </div>
      </div>
    </div>
  );
}
