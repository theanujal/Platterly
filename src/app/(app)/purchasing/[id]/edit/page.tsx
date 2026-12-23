import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { assertSharedOrAtMyLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission } from "@/lib/auth/require-session";
import { getPurchaseOrder } from "@/modules/purchasing/purchase-order";
import { listSupplierOptions, listSupplierProductMap } from "@/modules/suppliers/supplier";
import { listInventoryItems } from "@/modules/inventory/inventory";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { PurchaseOrderForm } from "../../_components/purchase-order-form";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("purchasing.meta");
  return { title: t("edit"), robots: { index: false, follow: false } };
}

export default async function EditPurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ inventory: ["edit"] }, organizationId);
  const po = await getPurchaseOrder(organizationId, id);
  if (!po) notFound();
  await assertSharedOrAtMyLocation(organizationId, session.user.id, po.kitchenId);
  if (po.status !== "DRAFT") redirect(`/purchasing/${id}`);
  const [suppliers, inventory, supplierProducts] = await Promise.all([listSupplierOptions(organizationId, po.supplierId), listInventoryItems(organizationId, po.kitchenId), listSupplierProductMap(organizationId)]);

  const [t, tNav] = await Promise.all([getTranslations("purchasing.edit"), getTranslations("shell.nav")]);

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("dashboard"), href: "/dashboard" }, { label: tNav("tabs.purchasing"), href: "/purchasing" }, { label: po.number, href: `/purchasing/${id}` }, { label: t("crumb") }]} />
      <h1 className="text-2xl font-semibold">{t("title", { number: po.number })}</h1>
      <Separator />
      <PurchaseOrderForm
        poId={po.id}
        suppliers={suppliers}
        options={inventory.map((i) => ({ id: i.id, name: i.name, unit: i.unit }))}
        supplierProducts={supplierProducts}
        initialValues={{
          supplierId: po.supplierId,
          notes: po.notes ?? "",
          items: po.items.map((i) => ({ inventoryId: i.inventoryId, quantity: String(Number(i.quantity)) })),
        }}
      />
    </div>
  );
}
