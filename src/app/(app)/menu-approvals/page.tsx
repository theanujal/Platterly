import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CalendarDays, ChefHat, Circle, Clock, TriangleAlert, Check, Lock, User } from "lucide-react";
import { getActiveLocation } from "@/modules/locations/active-location";
import { hasPermission, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { listMenuSelectionsForKitchen } from "@/modules/menu-approvals/menu-approval";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { TableCell } from "@/components/ui/table";
import { CatalogBrowser, type CatalogEntry, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { CATALOG_GRID_CLASSNAME } from "@/components/catalog/catalog-display";
import { MenuApprovalsFilterBar } from "./_components/menu-approvals-filter-bar";
import { MENU_SELECTION_STATUS_LABEL, MENU_SELECTION_STATUS_TONE } from "@/modules/orders/order-status";
import { getLocale, getTimeZone, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { formatQueueDate } from "./_components/queue-format";
import { intlLocale } from "@/lib/format/locale";
import { dateOnly } from "@/lib/time/timezone";
import type { MenuSelectionStatus } from "@/generated/prisma/enums";
import type { LucideIcon } from "lucide-react";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("menuApprovals.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

const STATUS_LABEL = MENU_SELECTION_STATUS_LABEL;

// Shared neutral/info/warning/success legend (modules/orders/order-status.ts) — one vocabulary across the queue, this page and the Order page.
const STATUS_VARIANT = MENU_SELECTION_STATUS_TONE;

const STATUS_ICON: Record<MenuSelectionStatus, LucideIcon> = {
  DRAFT: Circle,
  SENT_TO_CUSTOMER: Clock,
  CUSTOMER_REVIEWING: Clock,
  CHANGES_REQUESTED: TriangleAlert,
  CUSTOMER_APPROVED: Check,
  FINAL_LOCKED: Lock,
};

interface MenuApprovalsPageProps {
  searchParams: Promise<{ status?: string }>;
}

export default async function MenuApprovalsPage({ searchParams }: MenuApprovalsPageProps) {
  const { organizationId, session } = await requireActiveOrganization();
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ menus: ["approve"] }, organizationId);
  const [tMenu, t, tNav, locale] = await Promise.all([
    getTranslations("menuApprovalStatus"),
    getTranslations("menuApprovals.list"),
    getTranslations("shell.nav"),
    getLocale() as Promise<Locale>,
  ]);
  const timeZone = await getTimeZone();
  const formatDate = (date: Date) => formatQueueDate(date, locale, timeZone);
  const formatEventDay = (date: Date) => dateOnly(date, intlLocale(locale));
  const { status } = await searchParams;
  const validStatus = status && status in STATUS_LABEL ? (status as MenuSelectionStatus) : undefined;

  // Phase 4 of the Menu Approvals + Orders merge: the Orders list is the way in now. Anyone who can open it goes there (a status in the
  // address becomes the approval filter). This queue stays only for a role that can approve menus but cannot open Orders.
  if (await hasPermission({ orders: ["view"] }, organizationId)) redirect(validStatus ? `/orders?approval=${validStatus}` : "/orders");

  const menuSelections = await listMenuSelectionsForKitchen(organizationId, validStatus ? [validStatus] : undefined, locationId);

  const entries: CatalogEntry[] = menuSelections.map((menuSelection) => {
    const StatusIcon = STATUS_ICON[menuSelection.status];
    const customerName = menuSelection.event.customer.name;
    const reviewHref = `/menu-approvals/${menuSelection.id}`;
    const statusBadge = (
      <Badge variant={STATUS_VARIANT[menuSelection.status]}>
        <StatusIcon data-icon="inline-start" />
        {tMenu(menuSelection.status)}
      </Badge>
    );

    return {
      id: menuSelection.id,
      href: reviewHref,
      cardOwnsLink: true,
      searchText: `${customerName} ${menuSelection.event.name} ${menuSelection.event.assignedKitchen?.name ?? ""}`,
      sortValues: {
        updated: menuSelection.updatedAt.getTime(),
        eventDate: menuSelection.event.startDate.getTime(),
        customer: customerName,
      },
      // The whole card is one stretched link to the review page (after:inset-0), like the Orders card.
      card: (
        <div key={`card-${menuSelection.id}`} className="relative flex flex-1 flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {statusBadge}
            <span className="text-xs text-muted-foreground">{t("updated", { date: formatDate(menuSelection.updatedAt) })}</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="size-5" />
            </div>
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link
                href={reviewHref}
                className="truncate text-base font-semibold outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
              >
                {customerName}
              </Link>
              <span className="truncate text-sm text-muted-foreground">{menuSelection.event.name}</span>
            </div>
          </div>
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <span className="flex items-center gap-2">
              <CalendarDays className="size-4 shrink-0" />
              {formatEventDay(menuSelection.event.startDate)}
            </span>
            <span className="flex items-center gap-2">
              <ChefHat className="size-4 shrink-0" />
              {menuSelection.event.assignedKitchen?.name ?? t("noKitchen")}
            </span>
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-border pt-3 text-sm font-medium text-primary">
            {t("reviewMenu")}
            <ArrowRight className="size-4" />
          </div>
        </div>
      ),
      listRow: (
        <Fragment key={`row-${menuSelection.id}`}>
          <TableCell className="px-3 py-3">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <User className="size-5" />
              </span>
              <span className="max-w-56 truncate font-semibold">{customerName}</span>
            </div>
          </TableCell>
          <TableCell className="px-3 py-3 text-sm">{menuSelection.event.name}</TableCell>
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{formatEventDay(menuSelection.event.startDate)}</TableCell>
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{menuSelection.event.assignedKitchen?.name ?? "—"}</TableCell>
          <TableCell className="px-3 py-3">{statusBadge}</TableCell>
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{formatDate(menuSelection.updatedAt)}</TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex justify-end">
              <Button size="md" variant="outline" render={<Link href={reviewHref} />} nativeButton={false}>
                {t("review")}
              </Button>
            </div>
          </TableCell>
        </Fragment>
      ),
    };
  });

  const sortOptions: CatalogSortOption[] = [
    { value: "updated", label: t("sort.updated"), key: "updated", direction: "desc" },
    { value: "event-date", label: t("sort.eventDate"), key: "eventDate" },
    { value: "customer", label: t("sort.customer"), key: "customer" },
  ];
  const columnKeys = ["customer", "event", "eventDate", "kitchen", "status", "updated", "action"] as const;

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("dashboard"), href: "/dashboard" }, { label: tNav("menuApprovals") }]} />
      <div>
        <h1 className="text-2xl font-semibold">{tNav("menuApprovals")}</h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </div>
      <Separator />

      <CatalogBrowser
        entries={entries}
        columns={columnKeys.map((key) => t(`columns.${key}`))}
        richList
        gridColumnsClassName={CATALOG_GRID_CLASSNAME}
        searchPlaceholder={t("searchPlaceholder")}
        emptyLabel={t("empty")}
        filters={<MenuApprovalsFilterBar key="menu-approvals-filters" />}
        sortOptions={sortOptions}
        defaultView="list"
      />
    </div>
  );
}
