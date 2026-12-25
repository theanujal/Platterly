import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireActiveOrganization, requirePermission, canSee } from "@/lib/auth/require-session";
import { menuOptionsFor } from "@/modules/roles/redact";
import { listCustomers } from "@/modules/customers/customer";
import { listEventTypes } from "@/modules/events/event-type";
import { listMenus } from "@/modules/menus/menu";
import { orderTaxSetup } from "@/modules/payments/tax-settings";
import { myHeldLocation } from "@/modules/locations/active-location";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { NewOrderClient } from "./_components/new-order-client";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("orders.meta");
  return { title: t("new"), robots: { index: false, follow: false } };
}


export default async function NewOrderPage() {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ orders: ["create"] }, organizationId);
  const [t, tNav] = await Promise.all([getTranslations("orders.new"), getTranslations("shell.nav")]);
  const [customers, eventTypes, menus, showPrices, tax] = await Promise.all([
    listCustomers(organizationId),
    listEventTypes(organizationId),
    listMenus(organizationId),
    canSee("orderPrices", organizationId),
    myHeldLocation(organizationId, session.user.id).then((held) => orderTaxSetup(organizationId, undefined, false, held)),
  ]);

  return (
    <div className="flex flex-col gap-6 p-6 md:p-8">
      <NewOrderClient
        header={
          <div className="flex flex-col gap-4">
            <PageBreadcrumb items={[{ label: tNav("orders"), href: "/orders" }, { label: t("title") }]} />
            <div>
              <h1 className="text-2xl font-semibold">{t("title")}</h1>
              <p className="text-sm text-muted-foreground">{t("description")}</p>
            </div>
          </div>
        }
        customers={customers.map((c) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email }))}
        eventTypes={eventTypes.filter((t) => t.isActive).map((t) => ({ id: t.id, name: t.name }))}
        menus={menuOptionsFor(menus.filter((m) => m.isActive), showPrices)}
        showPrices={showPrices}
        tax={showPrices ? tax : undefined}
      />
    </div>
  );
}
