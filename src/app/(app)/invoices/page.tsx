import type { Metadata } from "next";
import { getActiveLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission, requireSensitive } from "@/lib/auth/require-session";
import { listInvoices } from "@/modules/invoices/invoice";
import { invoiceDisplayStatus } from "@/modules/invoices/invoice-status";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { CatalogBrowser, type CatalogEntry, type CatalogFilterOption, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { InvoiceCard, InvoiceListCells } from "./_components/invoice-list-items";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invoices.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

export default async function InvoicesPage() {
  const { organizationId, session } = await requireActiveOrganization();
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ invoices: ["view"] }, organizationId);
  // commercialDocuments is sensitive data, separate from the module (AJ, 2026-10-17).
  await requireSensitive("commercialDocuments", organizationId);
  const invoices = await listInvoices(organizationId, { locationId });
  const t = await getTranslations();

  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: t("invoices.list.sort.newest"), key: "newest", direction: "desc" },
    { value: "customer", label: t("invoices.list.sort.customer"), key: "customer" },
    { value: "amount-high", label: t("invoices.list.sort.amountHigh"), key: "amount", direction: "desc" },
  ];

  const filterOptions: CatalogFilterOption[] = [
    { key: "type", allLabel: t("invoices.list.filter.all"), options: [{ value: "INVOICE", label: t("invoices.list.filter.INVOICE") }, { value: "RECEIPT", label: t("invoices.list.filter.RECEIPT") }] },
  ];
  const columns = (["number", "type", "customer", "order", "amount", "due", "status"] as const).map((c) => t(`invoices.list.columns.${c}`));

  const entries: CatalogEntry[] = invoices.map((invoice) => {
    const item = { ...invoice, total: Number(invoice.total) };
    const status = invoiceDisplayStatus(invoice.status, invoice.dueDate);
    return {
      id: invoice.id,
      href: `/invoices/${invoice.id}`,
      searchText: `${invoice.number} ${invoice.customerName} ${invoice.order.orderNumber ?? ""}`,
      filterValues: { type: invoice.type },
      sortValues: { customer: invoice.customerName, amount: item.total, newest: invoice.createdAt.getTime() },
      card: <InvoiceCard invoice={item} status={status} />,
      listRow: <InvoiceListCells invoice={item} status={status} />,
    };
  });

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("shell.nav.dashboard"), href: "/dashboard" }, { label: t("invoices.list.title") }]} />
      <div>
        <h1 className="text-2xl font-semibold">{t("invoices.list.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("invoices.list.subtitle")}</p>
      </div>
      <Separator />
      <CatalogBrowser
        entries={entries}
        columns={columns}
        searchPlaceholder={t("invoices.list.search")}
        emptyLabel={t("invoices.list.empty")}
        filterOptions={filterOptions}
        sortOptions={sortOptions}
        richList
        defaultView="list"
        gridColumnsClassName="grid-cols-[repeat(auto-fill,minmax(min(20rem,100%),1fr))]"
      />
    </div>
  );
}
