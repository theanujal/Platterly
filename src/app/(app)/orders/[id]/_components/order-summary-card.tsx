import { CalendarClock, CalendarDays, ChefHat, Hash, History, MapPin, ReceiptText, Tag, User, Users } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { intlLocale } from "@/lib/format/locale";
import { SummaryCard, SummaryRow } from "../../_components/order-form-parts";
import type { OrderStatus } from "@/generated/prisma/enums";

const fmt = (d: Date, locale: Locale) => d.toLocaleString(intlLocale(locale), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/**
 * Sidebar summary on the Order detail page (AJ, 2026-09-30): number,
 * kitchen and timestamps, with a copy icon that puts them on the clipboard as plain text.
 */
export function OrderSummaryCard({
  orderNumber,
  status,
  assignedKitchen,
  showKitchen,
  createdAt,
  updatedAt,
  customer,
  orderType,
  eventType,
  eventDate,
  venue,
  guests,
}: {
  customer: string;
  orderType: string;
  eventType: string | null;
  eventDate: string;
  venue: string | null;
  guests: { total: number; adults: number; below5: number; from5to10: number };
  orderNumber: string | null;
  status: OrderStatus;
  assignedKitchen: string | null;
  /** Only a kitchen that works from more than one location has an assigned kitchen to show. */
  showKitchen: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  const tOrder = useTranslations("orderStatus");
  const t = useTranslations("orders.summary");
  const locale = useLocale() as Locale;
  const notSet = t("notSet");
  const notAssigned = t("notAssigned");
  const breakdown = t("guestBreakdown", { adults: guests.adults, below5: guests.below5, from5to10: guests.from5to10 });
  const copyText = [
    t("copyLines.orderNumber", { value: orderNumber ?? "—" }),
    t("copyLines.status", { value: tOrder(status) }),
    t("copyLines.customer", { value: customer }),
    t("copyLines.orderType", { value: orderType }),
    t("copyLines.eventType", { value: eventType ?? notSet }),
    t("copyLines.eventDate", { value: eventDate }),
    t("copyLines.venue", { value: venue || notSet }),
    t("copyLines.guests", { total: guests.total, breakdown }),
    ...(showKitchen ? [t("copyLines.kitchen", { value: assignedKitchen ?? notAssigned })] : []),
    t("copyLines.createdOn", { value: fmt(createdAt, locale) }),
    t("copyLines.lastUpdated", { value: fmt(updatedAt, locale) }),
  ].join("\n");

  return (
    <SummaryCard icon={ReceiptText} title={t("title")} action={<CopyButton value={copyText} label={t("copy")} iconOnly />}>
      <SummaryRow icon={Hash} label={t("orderNo")}>
        {orderNumber ?? "—"}
      </SummaryRow>
      <SummaryRow icon={User} label={t("customer")}>
        <span className="break-words">{customer}</span>
      </SummaryRow>
      <SummaryRow icon={Users} label={t("orderType")}>
        {orderType}
      </SummaryRow>
      <SummaryRow icon={Tag} label={t("eventType")}>
        {eventType ?? notSet}
      </SummaryRow>
      <SummaryRow icon={CalendarDays} label={t("eventDate")}>
        {eventDate}
      </SummaryRow>
      <SummaryRow icon={MapPin} label={t("venue")}>
        <span className="break-words">{venue || notSet}</span>
      </SummaryRow>
      <SummaryRow icon={Users} label={t("guests")}>
        <span>{guests.total}</span>
        <span className="text-xs font-normal text-muted-foreground">({breakdown})</span>
      </SummaryRow>
      {showKitchen && (
        <SummaryRow icon={ChefHat} label={t("kitchen")}>
          <span className="break-words">{assignedKitchen ?? notAssigned}</span>
        </SummaryRow>
      )}
      <SummaryRow icon={CalendarClock} label={t("createdOn")}>
        {fmt(createdAt, locale)}
      </SummaryRow>
      <SummaryRow icon={History} label={t("lastUpdate")}>
        {fmt(updatedAt, locale)}
      </SummaryRow>
    </SummaryCard>
  );
}
