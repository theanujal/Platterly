import { createElement, Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { Plus, User, MapPin, CalendarDays, Clock, type LucideProps } from "lucide-react";
import { requireActiveOrganization, requirePermission, canSee } from "@/lib/auth/require-session";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { listQuotations } from "@/modules/quotations/quotation";
import { getEventTypeIcon } from "@/lib/event-type-icons";
import { formatEventWhen } from "@/modules/orders/order-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TableCell } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import {
  CatalogBrowser,
  type CatalogEntry,
  type CatalogSortOption,
  CATALOG_ADD_TILE_CLASSNAME,
  CatalogAddTileContent,
} from "@/components/catalog/catalog-browser";
import { QuotationsFilterBar } from "./_components/quotations-filter-bar";
import { STATUS_VARIANT, STATUS_ICON } from "./_components/quotation-display";
import type { QuotationStatus } from "@/generated/prisma/enums";
import { docMoney } from "@/lib/money/format";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { formatQuotationDay } from "./quotation-format";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("quotations.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

// Badge pads its leading edge tighter when it sees this attribute on an icon child (same convention as order-card.tsx).
const INLINE_START_ICON = { "data-icon": "inline-start" } as LucideProps;

interface QuotationsPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function QuotationsPage({ searchParams }: QuotationsPageProps) {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["view"] }, organizationId);
  const { status } = await searchParams;
  const validStatus = status && status in STATUS_VARIANT ? (status as QuotationStatus) : undefined;
  const t = await getTranslations();
  const locale = (await getLocale()) as Locale;

  // Totals are order prices (Sensitive data), separate from opening Quotations (AJ, 2026-10-17).
  const showMoney = await canSee("orderPrices", organizationId);
  const quotations = await listQuotations(organizationId, { status: validStatus, when: "upcoming", excludeConverted: true });
  const now = new Date();
  const timeZone = await getTenantTimeZone(organizationId);

  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: t("customers.list.sort.newest"), key: "newest", direction: "desc" },
    { value: "customer", label: t("quotations.list.sort.customer"), key: "customer" },
    ...(showMoney
      ? [
          { value: "total-high", label: t("quotations.list.sort.totalHigh"), key: "total", direction: "desc" as const },
          { value: "total-low", label: t("quotations.list.sort.totalLow"), key: "total" },
        ]
      : []),
  ];

  // Card/list built to match the Order Card's design language (avatar, divided stat row, footer amount)
  // per AJ's request (2026-09-28) — Quotation's own thinner field set (no guests, no payment/advance,
  // nullable event dates) means the helpers here are Quotation-specific, not reused from order-card.ts.
  const entries: CatalogEntry[] = quotations.map((quotation) => {
    const StatusIcon = STATUS_ICON[quotation.status];
    const EventTypeIcon = quotation.eventType ? getEventTypeIcon(quotation.eventType.icon) : null;
    const eventDateLabel = quotation.eventStartDate ? formatEventWhen(quotation.eventStartDate, quotation.eventEndDate ?? quotation.eventStartDate, now, timeZone, locale, { today: t("orders.card.today"), tomorrow: t("orders.card.tomorrow") }) : "—";
    const validUntilLabel = quotation.validUntil ? formatQuotationDay(quotation.validUntil, locale) : "—";
    const statusBadge = (
      <Badge variant={STATUS_VARIANT[quotation.status]}>
        <StatusIcon data-icon="inline-start" />
        {t(`quotationStatus.${quotation.status}`)}
      </Badge>
    );

    return {
      id: quotation.id,
      href: `/quotations/${quotation.id}`,
      searchText: `${quotation.customer.name} ${quotation.customer.phone}`,
      sortValues: { customer: quotation.customer.name, ...(showMoney ? { total: Number(quotation.total) } : {}), newest: quotation.createdAt.getTime() },
      card: (
        <div key={`card-${quotation.id}`} className="flex h-full flex-col gap-4 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 flex-1 basis-24 items-center gap-3">
              <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <User className="size-5" />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <span className="truncate text-base font-semibold">{quotation.customer.name}</span>
                {quotation.venue && (
                  <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0" />
                    <span className="truncate">{quotation.venue}</span>
                  </span>
                )}
              </div>
            </div>
            {statusBadge}
          </div>

          {quotation.eventType && EventTypeIcon && (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline">
                {createElement(EventTypeIcon, INLINE_START_ICON)}
                {quotation.eventType.name}
              </Badge>
            </div>
          )}

          {/* Vertical divider between cells, no border-t above — matches the Order Card's own stat row. */}
          <div className="grid grid-cols-2 items-center gap-x-3 divide-x divide-border">
            <div className="flex min-w-0 items-center gap-2.5 pr-3">
              <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">{t("orders.card.eventDate")}</span>
                <span className="truncate text-sm font-semibold">{eventDateLabel}</span>
              </div>
            </div>
            <div className="flex min-w-0 items-center gap-2.5 pl-3">
              <Clock className="size-5 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-col">
                <span className="text-xs text-muted-foreground">{t("quotations.list.columns.validUntil")}</span>
                <span className="truncate text-sm font-semibold">{validUntilLabel}</span>
              </div>
            </div>
          </div>

          {showMoney && (
            <div className="mt-auto flex flex-col gap-0.5 border-t border-border pt-4">
              <span className="text-xs text-muted-foreground">{t("orders.form.summary.totalAmount")}</span>
              <span className="text-xl font-bold">{docMoney(quotation.currency)(quotation.total)}</span>
            </div>
          )}
        </div>
      ),
      // Rich list — a Customer cell (avatar, name, venue) and an Event cell (date, event type below)
      // merged the same way Orders' own list merges cells, instead of separate Name/Event Type columns.
      listRow: (
        <Fragment key={`row-${quotation.id}`}>
          <TableCell className="px-3 py-3">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <User className="size-5" />
              </div>
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="max-w-44 truncate font-semibold">{quotation.customer.name}</span>
                {quotation.venue && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <MapPin className="size-3.5 shrink-0" />
                    <span className="max-w-44 truncate">{quotation.venue}</span>
                  </span>
                )}
              </div>
            </div>
          </TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex items-center gap-3">
              <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-medium whitespace-nowrap">{eventDateLabel}</span>
                {quotation.eventType && <span className="max-w-40 truncate text-xs text-muted-foreground">{quotation.eventType.name}</span>}
              </div>
            </div>
          </TableCell>
          {showMoney && <TableCell className="px-3 py-3 font-semibold">{docMoney(quotation.currency)(quotation.total)}</TableCell>}
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{validUntilLabel}</TableCell>
          <TableCell className="px-3 py-3">{statusBadge}</TableCell>
        </Fragment>
      ),
    };
  });

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("shell.nav.dashboard"), href: "/dashboard" }, { label: t("quotations.list.title") }]} />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{t("quotations.list.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("quotations.list.subtitle")}</p>
        </div>
        <Button render={<Link href="/quotations/new" />} nativeButton={false}>
          <Plus className="size-4" />
          {t("quotations.list.create")}
        </Button>
      </div>
      <Separator />

      <CatalogBrowser
        entries={entries}
        addTile={
          <Link key="quotations-add-tile" href="/quotations/new" className={CATALOG_ADD_TILE_CLASSNAME}>
            <CatalogAddTileContent label={t("quotations.list.create")} description={t("quotations.list.addTileDescription")} />
          </Link>
        }
        columns={[t("orders.list.columns.customer"), t("orders.list.columns.event"), ...(showMoney ? [t("quotations.list.columns.total")] : []), t("quotations.list.columns.validUntil"), t("orders.list.columns.status")]}
        searchPlaceholder={t("quotations.list.search")}
        emptyLabel={t("quotations.list.empty")}
        filters={<QuotationsFilterBar key="quotations-filters" />}
        sortOptions={sortOptions}
        richList
        defaultView="list"
        // The card now carries a divided stat row plus a footer amount block (matching the Order
        // Card's own layout) and needs more room than the default grid gives it.
        gridColumnsClassName="grid-cols-[repeat(auto-fill,minmax(min(22rem,100%),1fr))]"
      />
    </div>
  );
}
