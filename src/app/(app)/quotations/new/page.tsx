import type { Metadata } from "next";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { menuOptionsFor } from "@/modules/roles/redact";
import { listCustomers } from "@/modules/customers/customer";
import { listEventTypes } from "@/modules/events/event-type";
import { listMenus } from "@/modules/menus/menu";
import { orderTaxSetup } from "@/modules/payments/tax-settings";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { NewQuotationClient } from "./_components/new-quotation-client";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("quotations.meta");
  return { title: t("new"), robots: { index: false, follow: false } };
}


export default async function NewQuotationPage() {
  const { organizationId } = await requireActiveOrganization();
  await requirePermission({ quotations: ["create"] }, organizationId);
  const [customers, eventTypes, menus, canBypassDateRestriction, showPrices, tax] = await Promise.all([
    listCustomers(organizationId),
    listEventTypes(organizationId),
    listMenus(organizationId),
    hasPermission({ orders: ["bypass_date_restriction"] }, organizationId),
    canSee("orderPrices", organizationId),
    orderTaxSetup(organizationId),
  ]);
  const t = await getTranslations("quotations");

  return (
    <div className="flex flex-col gap-6 p-6 md:p-8">
      <NewQuotationClient
        header={
          <div className="flex flex-col gap-4">
            <PageBreadcrumb items={[{ label: t("list.title"), href: "/quotations" }, { label: t("list.create") }]} />
            <div>
              <h1 className="text-2xl font-semibold">{t("list.create")}</h1>
              <p className="text-sm text-muted-foreground">{t("new.subtitle")}</p>
            </div>
          </div>
        }
        customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone }))}
        eventTypes={eventTypes.filter((t) => t.isActive).map((t) => ({ id: t.id, name: t.name }))}
        menus={menuOptionsFor(menus.filter((m) => m.isActive), showPrices)}
        showPrices={showPrices}
        tax={showPrices ? tax : undefined}
        canBypassDateRestriction={canBypassDateRestriction}
      />
    </div>
  );
}
