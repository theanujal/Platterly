import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Download, Plus } from "lucide-react";
import { getActiveLocation } from "@/modules/locations/active-location";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { listPurchaseOrders } from "@/modules/purchasing/purchase-order";
import { isPriced, orderedValue, PO_STATUS_LABEL, PO_STATUS_TONE } from "@/modules/purchasing/po-math";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { IconTip } from "@/components/ui/icon-tip";
import { SectionTabs } from "@/components/app-shell/section-tabs";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { TableCell } from "@/components/ui/table";
import { CatalogBrowser, type CatalogEntry, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { CATALOG_GRID_CLASSNAME, CatalogCardBody } from "@/components/catalog/catalog-display";
import { docMoney } from "@/lib/money/format";
import type { PurchaseOrderStatus } from "@/generated/prisma/enums";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("purchasing.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

const STATUSES = Object.keys(PO_STATUS_LABEL) as PurchaseOrderStatus[];

export default async function PurchasingPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const { organizationId, session } = await requireActiveOrganization();
  const { locationId } = await getActiveLocation(organizationId, session.user.id);
  await requirePermission({ inventory: ["view"] }, organizationId);
  const filter = STATUSES.includes(status as PurchaseOrderStatus) ? (status as PurchaseOrderStatus) : undefined;
  const [orders, canCreate, showCosts] = await Promise.all([listPurchaseOrders(organizationId, filter, undefined, locationId), hasPermission({ inventory: ["create"] }, organizationId), canSee("supplierCosts", organizationId)]);
  const [t, tStatus, tNav] = await Promise.all([getTranslations("purchasing.list"), getTranslations("poStatus"), getTranslations("shell.nav")]);

  // Orders raised without prices have no value yet (₹0.00 would read as a real total); received stock is valued at the price actually paid on each receipt.
  function totalOf(po: (typeof orders)[number]) {
    const money = docMoney(po.currency);
    const lines = po.items.map((i) => ({ quantity: Number(i.quantity), receivedQuantity: Number(i.receivedQuantity), unitCost: Number(i.unitCost) }));
    const received = po.items.reduce((sum, i) => {
      const receiptQty = i.receiptLines.reduce((q, l) => q + Number(l.quantity), 0);
      const legacy = Math.max(0, Number(i.receivedQuantity) - receiptQty);
      return sum + i.receiptLines.reduce((v, l) => v + Number(l.quantity) * Number(l.unitCost), 0) + legacy * Number(i.unitCost);
    }, 0);
    if (isPriced(lines)) return { text: money(orderedValue(lines)), sort: orderedValue(lines), muted: false };
    if (received > 0) return { text: t("received", { amount: money(received) }), sort: received, muted: false };
    return { text: t("notPriced"), sort: 0, muted: true };
  }

  const entries: CatalogEntry[] = orders.map((po) => {
    const total = totalOf(po);
    const status = <Badge variant={PO_STATUS_TONE[po.status]}>{tStatus(po.status)}</Badge>;
    return {
      id: po.id,
      href: `/purchasing/${po.id}`,
      searchText: `${po.number} ${po.supplier.name} ${tStatus(po.status)}`,
      sortValues: { newest: po.createdAt.getTime(), number: po.number, ...(showCosts ? { total: total.sort } : {}) },
      card: (
        <CatalogCardBody
          title={po.number}
          titleIcon={ClipboardList}
          titleHref={`/purchasing/${po.id}`}
          description={po.supplier.name}
          footer={showCosts ? <span className={total.muted ? "text-sm font-normal text-muted-foreground" : "text-base font-semibold"}>{total.text}</span> : undefined}
          statusBadge={status}
        />
      ),
      listRow: (
        <>
          <TableCell className="px-3 py-3">
            <Link href={`/purchasing/${po.id}`} className="font-semibold text-primary hover:underline">
              {po.number}
            </Link>
          </TableCell>
          <TableCell className="px-3 py-3 text-sm">{po.supplier.name}</TableCell>
          <TableCell className="px-3 py-3">{status}</TableCell>
          <TableCell className="px-3 py-3 text-sm">{po.items.length}</TableCell>
          {showCosts && <TableCell className={`px-3 py-3 text-sm ${total.muted ? "text-muted-foreground" : "font-semibold"}`}>{total.text}</TableCell>}
          <TableCell className="px-3 py-3">
            <div className="flex justify-end">
              <IconTip label={t("pdf")}>
                <Button variant="ghost" size="icon" render={<a href={`/purchasing/${po.id}/pdf`} download />} nativeButton={false} aria-label={t("pdfFor", { number: po.number })}>
                  <Download className="size-4" aria-hidden />
                </Button>
              </IconTip>
            </div>
          </TableCell>
        </>
      ),
    };
  });
  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: t("sort.newest"), key: "newest", direction: "desc" },
    { value: "number", label: t("sort.number"), key: "number" },
    ...(showCosts ? [{ value: "total", label: t("sort.total"), key: "total", direction: "desc" as const }] : []),
  ];

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("dashboard"), href: "/dashboard" }, { label: tNav("groups.stock") }]} />
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">{tNav("groups.stock")}</h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        {canCreate && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" render={<Link href="/purchasing/new?from=low-stock" />} nativeButton={false}>
              {t("reorder")}
            </Button>
            <Button render={<Link href="/purchasing/new" />} nativeButton={false}>
              <Plus className="size-4" /> {t("newOrder")}
            </Button>
          </div>
        )}
      </div>
      <SectionTabs group="stock" active="/purchasing" organizationId={organizationId} />

      <CatalogBrowser
        entries={entries}
        columns={[t("columns.order"), t("columns.supplier"), t("columns.status"), t("columns.items"), ...(showCosts ? [t("columns.total")] : []), t("columns.actions")]}
        richList
        gridColumnsClassName={CATALOG_GRID_CLASSNAME}
        searchPlaceholder={t("search")}
        emptyLabel={filter ? t("emptyStatus", { status: filter }) : t("empty")}
        sortOptions={sortOptions}
        defaultView="list"
        filters={
          <div key="status-filter" className="flex flex-wrap gap-2" role="group" aria-label={t("filter")}>
            <Button size="md" variant={filter ? "outline" : "default"} render={<Link href="/purchasing" />} nativeButton={false}>
              {t("all")}
            </Button>
            {STATUSES.map((s) => (
              <Button key={s} size="md" variant={filter === s ? "default" : "outline"} render={<Link href={`/purchasing?status=${s}`} />} nativeButton={false}>
                {tStatus(s)}
              </Button>
            ))}
          </div>
        }
      />
    </div>
  );
}
