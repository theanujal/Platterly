import type { Metadata } from "next";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { listCustomers } from "@/modules/customers/customer";
import { prisma } from "@/lib/db";
import { canonicalUrl } from "@/lib/seo/canonical";
import { prefillMenuUrl } from "@/modules/customers/prefill-link";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { CatalogBrowser, type CatalogEntry, type CatalogFilterOption, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { AddCustomerDialog } from "./_components/add-customer-dialog";
import { EditCustomerDialog } from "./_components/edit-customer-dialog";
import { CustomerCard, CustomerListCells, buildMenuMessageLinks, type CustomerDisplayData } from "./_components/customer-display";
import { getChatChannels } from "@/lib/settings/chat-channels";
import type { CustomerFormValues } from "./_components/customer-form";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("customers.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

export default async function CustomersPage() {
  const t = await getTranslations("customers.list");
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ customers: ["view"] }, organizationId);
  const [customers, organization, chat] = await Promise.all([
    listCustomers(organizationId),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { name: true, slug: true, slugChangeCount: true } }),
    getChatChannels(organizationId),
  ]);
  const menuUrl = organization.slugChangeCount > 0 ? canonicalUrl(`/${organization.slug}`) : null;

  const entries: CatalogEntry[] = customers.map((customer) => {
    const initialValues: CustomerFormValues = {
      name: customer.name,
      phone: customer.phone,
      email: customer.email ?? "",
      notes: customer.notes ?? "",
      isActive: customer.isActive,
      isEnquiry: customer.isEnquiry,
      leadSource: customer.leadSource ?? "MANUAL_ENTRY",
    };

    const display: CustomerDisplayData = {
      id: customer.id,
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      status: customer.status,
      isActive: customer.isActive,
      orderCount: customer.orderCount,
      lastOrderAt: customer.lastOrderAt,
    };
    const menuLinks = buildMenuMessageLinks(customer, organization.name, menuUrl && prefillMenuUrl(menuUrl, customer.id), chat);
    const editAction = <EditCustomerDialog customerId={customer.id} name={customer.name} initialValues={initialValues} />;

    return {
      id: customer.id,
      href: `/customers/${customer.id}`,
      cardOwnsLink: true,
      searchText: `${customer.name} ${customer.phone} ${customer.email ?? ""}`,
      filterValues: { activeStatus: customer.isActive ? "ACTIVE" : "INACTIVE", recordStatus: customer.status },
      sortValues: { name: customer.name, newest: customer.createdAt.getTime() },
      card: <CustomerCard customer={display} menuLinks={menuLinks} editAction={editAction} />,
      listRow: <CustomerListCells customer={display} menuLinks={menuLinks} editAction={editAction} />,
    };
  });

  const filterOptions: CatalogFilterOption[] = [
    {
      key: "recordStatus",
      allLabel: t("filters.all"),
      options: [
        { value: "LEAD", label: t("filters.leads") },
        { value: "CUSTOMER", label: t("filters.customers") },
      ],
    },
    {
      key: "activeStatus",
      allLabel: t("filters.status"),
      options: [
        { value: "ACTIVE", label: t("filters.active") },
        { value: "INACTIVE", label: t("filters.inactive") },
      ],
    },
  ];

  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: t("sort.newest"), key: "newest", direction: "desc" },
    { value: "name", label: t("sort.name"), key: "name" },
  ];

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("breadcrumbDashboard"), href: "/dashboard" }, { label: t("title") }]} />
      {/* Wraps only when a one-word heading (Tamil) plus the Add button can't share 375 px. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-semibold">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>
        <AddCustomerDialog />
      </div>
      <Separator />

      <CatalogBrowser
        entries={entries}
        addTile={<AddCustomerDialog variant="tile" />}
        columns={[t("columns.customer"), t("columns.contact"), t("columns.status"), t("columns.totalOrders"), t("columns.lastOrder"), ""]}
        richList
        defaultView="list"
        gridColumnsClassName="grid-cols-1 md:grid-cols-2 xl:grid-cols-3"
        searchPlaceholder={t("search")}
        emptyLabel={t("empty")}
        filterOptions={filterOptions}
        sortOptions={sortOptions}
      />
    </div>
  );
}
