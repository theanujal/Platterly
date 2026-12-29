import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import { CatalogBrowser, type CatalogEntry } from "@/components/catalog/catalog-browser";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { canSee, requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { intlLocale } from "@/lib/format/locale";
import { formatFor } from "@/lib/money/format";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { instant, sameDateOnly } from "@/lib/time/timezone";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listDeletedOrders } from "@/modules/orders/deleted-orders";
import { formatDateRange, getGuestCount } from "@/modules/orders/order-card";
import { DeletedOrderCard, DeletedOrderCells, type DeletedOrderRow } from "./_components/deleted-order-row";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("orders.deleted");
  return { title: `${t("title")} — Caterly`, robots: { index: false, follow: false } };
}

/** Deleted Orders (#220): everything `deleteOrder` marked, in grey, with Recall. The same right as deleting an order. */
export default async function DeletedOrdersPage() {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ orders: ["delete"] }, organizationId);
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const [orders, showMoney, timeZone, km, t, tList, tNav, locale] = await Promise.all([
    listDeletedOrders(organizationId, locationId),
    canSee("orderPrices", organizationId),
    getTenantTimeZone(organizationId),
    getKitchenMoney(organizationId),
    getTranslations("orders.deleted"),
    getTranslations("orders.list"),
    getTranslations("shell.nav"),
    getLocale() as Promise<Locale>,
  ]);
  const { money } = formatFor(km);

  const entries: CatalogEntry[] = orders.map((order) => {
    const row: DeletedOrderRow = {
      id: order.id,
      orderNumber: order.orderNumber,
      customerName: order.customer.name,
      eventDate: formatDateRange(order.eventStartDate, order.eventEndDate, locale),
      eventType: order.eventType?.name ?? null,
      guests: getGuestCount(order),
      amount: showMoney ? money(Number(order.total)) : null,
      deletedOn: instant(order.deletedAt!, timeZone, intlLocale(locale)),
      deletedByName: order.deletedByName,
      severalDays: !sameDateOnly(order.eventStartDate, order.eventEndDate),
    };
    return {
      id: order.id,
      href: `/orders/deleted/${order.id}`,
      cardOwnsLink: true,
      searchText: `${order.customer.name} ${order.customer.phone} ${order.orderNumber ?? ""}`,
      card: <DeletedOrderCard key={`card-${order.id}`} order={row} />,
      listRow: <DeletedOrderCells key={`row-${order.id}`} order={row} />,
    };
  });

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("orders"), href: "/orders" }, { label: t("title") }]} />
      <div>
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <Separator />
      <CatalogBrowser
        entries={entries}
        columns={[tList("columns.orderNumber"), tList("columns.customer"), tList("columns.event"), tList("columns.guests"), ...(showMoney ? [tList("columns.amount")] : []), t("deleted"), t("recall")]}
        richList
        defaultView="list"
        searchPlaceholder={tList("searchPlaceholder")}
        emptyLabel={t("empty")}
        gridColumnsClassName="grid-cols-[repeat(auto-fill,minmax(min(22rem,100%),1fr))]"
      />
    </div>
  );
}
