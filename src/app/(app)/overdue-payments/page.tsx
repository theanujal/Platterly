import type { Metadata } from "next";
import { getActiveLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission, hasPermission, requireSensitive } from "@/lib/auth/require-session";
import { listOverdueOrders } from "@/modules/orders/order";
import { SectionTabs } from "@/components/app-shell/section-tabs";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { CatalogBrowser, type CatalogEntry, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { OverdueCard, OverdueListCells, OverdueTiles } from "./_components/overdue-list-items";
import { getTranslations } from "next-intl/server";
import { getKitchenMoney } from "@/lib/money/kitchen-money";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invoices.meta");
  return { title: t("overdue"), robots: { index: false, follow: false } };
}

export default async function OverduePaymentsPage() {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ payments: ["view"] }, organizationId);
  // paymentDetails is sensitive data, separate from the module (AJ, 2026-10-17).
  await requireSensitive("paymentDetails", organizationId);
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  const [rows, canRecord, canOpenOrders] = await Promise.all([
    listOverdueOrders(organizationId, locationId),
    hasPermission({ payments: ["create"] }, organizationId),
    // The order page needs orders:edit, which e.g. the Accounts team does not have.
    hasPermission({ orders: ["edit"] }, organizationId),
  ]);
  const t = await getTranslations();
  const { currency } = await getKitchenMoney(organizationId);

  const sortOptions: CatalogSortOption[] = [
    { value: "oldest", label: t("invoices.overdue.sort.oldest"), key: "days", direction: "desc" },
    { value: "amount-high", label: t("invoices.list.sort.amountHigh"), key: "amount", direction: "desc" },
    { value: "customer", label: t("invoices.list.sort.customer"), key: "customer" },
  ];

  const entries: CatalogEntry[] = rows.map((r) => ({
    id: r.id,
    href: canOpenOrders ? `/orders/${r.id}` : undefined,
    // The card holds a phone link and a button, so the customer name is its (stretched) link instead of the card being one.
    cardOwnsLink: true,
    searchText: `${r.orderNumber ?? ""} ${r.customer.name} ${r.customer.phone} ${r.venue ?? ""}`,
    sortValues: { days: r.daysOverdue, amount: r.balance, customer: r.customer.name },
    card: <OverdueCard r={r} canRecord={canRecord} canOpenOrders={canOpenOrders} currency={currency} />,
    listRow: <OverdueListCells r={r} canRecord={canRecord} currency={currency} />,
  }));

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("shell.nav.dashboard"), href: "/dashboard" }, { label: t("shell.nav.groups.finance") }]} />
      <div>
        <h1 className="text-2xl font-semibold">{t("shell.nav.groups.finance")}</h1>
        <p className="text-sm text-muted-foreground">{t("invoices.overdue.subtitle")}</p>
      </div>
      <SectionTabs group="finance" active="/overdue-payments" organizationId={organizationId} />
      <OverdueTiles rows={rows} currency={currency} />
      <CatalogBrowser
        entries={entries}
        columns={[
          t("invoices.list.columns.order"),
          t("invoices.list.columns.customer"),
          t("invoices.overdue.columns.overdue"),
          t("invoices.overdue.columns.total"),
          t("invoices.overdue.columns.paid"),
          t("invoices.overdue.columns.balance"),
          canRecord ? t("invoices.overdue.columns.action") : "",
        ]}
        searchPlaceholder={t("invoices.overdue.search")}
        emptyLabel={t("invoices.overdue.empty")}
        sortOptions={sortOptions}
        richList
        defaultView="list"
        gridColumnsClassName="grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]"
      />
    </div>
  );
}
