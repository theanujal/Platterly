import type { Metadata } from "next";
import { Boxes } from "lucide-react";
import { getActiveLocation } from "@/modules/locations/active-location";
import { listLocations } from "@/modules/locations/locations";
import { requireActiveOrganization, requirePermission, hasPermission, canSee } from "@/lib/auth/require-session";
import { listInventoryItems, lockedUnitIds } from "@/modules/inventory/inventory";
import { Badge } from "@/components/ui/badge";
import { TableCell } from "@/components/ui/table";
import { SectionTabs } from "@/components/app-shell/section-tabs";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { CATALOG_GRID_CLASSNAME, CatalogCardBody, CatalogCardMedia, CatalogNameCell } from "@/components/catalog/catalog-display";
import { CatalogBrowser, type CatalogEntry, type CatalogFilterOption, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { expiryByItem } from "@/modules/inventory/batches";
import { sharedOrAt } from "@/modules/locations/scope";
import { valueStock } from "@/modules/inventory/valuation";
import { listSupplierOptions } from "@/modules/suppliers/supplier";
import { AddInventoryDialog } from "./_components/add-inventory-dialog";
import { AddInventoryMenu } from "./_components/add-inventory-menu";
import { listIngredientCatalog } from "@/modules/inventory/catalog/catalog";
import { InventoryCardActions } from "./_components/inventory-card-actions";
import type { InventoryFormValues } from "./_components/inventory-form";
import { dateOnly } from "@/lib/time/timezone";
import { getLocale, getTranslations } from "next-intl/server";
import { intlLocale } from "@/lib/format/locale";
import type { Locale } from "@platterly/messages";
import { categoryLabel } from "./inventory-labels";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";
import { parseAllergenSet } from "@platterly/contract/allergens";
import { suggestAllergens } from "@/modules/library/suggest-allergens";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("inventory.meta");
  return { title: t("list"), robots: { index: false, follow: false } };
}

// Shared neutral/info/warning/success/danger legend (AJ, 2026-09-19) — Low
// Stock used to render "secondary" (the same neutral gray as an inactive
// item), when it's actually a caution state, not a neutral one.
// The code is the filter value, so a status picked in any language filters the same rows (`inventory.status.<code>`).
function stockStatus(stock: number, threshold: number | null) {
  if (stock <= 0) return { code: "out" as const, variant: "danger" as const };
  if (threshold !== null && stock <= threshold) return { code: "low" as const, variant: "warning" as const };
  return { code: "in" as const, variant: "success" as const };
}

function toDateInputValue(date: Date | null) {
  return date ? date.toISOString().slice(0, 10) : "";
}

const formatDate = (date: Date, locale: Locale) => dateOnly(date, intlLocale(locale));

export default async function InventoryPage() {
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ inventory: ["view"] }, organizationId);
  // Unit costs and stock value are supplier costs (Sensitive data), separate from opening Stock & Supplies (AJ, 2026-10-17).
  const showCosts = await canSee("supplierCosts", organizationId);
  const active = await getActiveLocation(organizationId, session.user.id);
  const [items, supplierOptions, allLocations, catalog, unitLockedIds] = await Promise.all([
    listInventoryItems(organizationId, active.locationId),
    listSupplierOptions(organizationId),
    active.enabled ? listLocations(organizationId) : Promise.resolve([]),
    listIngredientCatalog(organizationId, active.locationId),
    lockedUnitIds(organizationId),
  ]);
  const [expiry, valuation] = await Promise.all([expiryByItem(organizationId, items.map((i) => i.id)), valueStock(organizationId, sharedOrAt(active.locationId))]);
  const suggestions = await suggestAllergens(organizationId, items.filter((i) => i.allergens === null).map((i) => i.name));
  const canEditStock =await hasPermission({ inventory: ["edit"] }, organizationId);
  const locations = active.enabled ? allLocations.map((l) => ({ id: l.id, name: l.name })) : null;
  const locationName = new Map(allLocations.map((l) => [l.id, l.name]));
  const [t, tCategory, tNav, locale] = await Promise.all([getTranslations("inventory"), getTranslations("inventoryCategory"), getTranslations("shell.nav"), getLocale() as Promise<Locale>]);
  const category = (stored: string) => categoryLabel(tCategory, stored);
  const { money } = formatFor(await getKitchenMoney(organizationId));

  const entries: CatalogEntry[] = items.map((item) => {
    const stock = Number(item.stockCount);
    const threshold = item.lowStockThreshold !== null ? Number(item.lowStockThreshold) : null;
    const status = stockStatus(stock, threshold);
    const statusLabel = t(`status.${status.code}`);

    const initialValues: InventoryFormValues = {
      name: item.name,
      category: item.category,
      description: item.description ?? "",
      unit: item.unit,
      lowStockThreshold: item.lowStockThreshold?.toString() ?? "",
      costPerUnit: showCosts ? item.costPerUnit?.toString() ?? "" : "",
      storageLocation: item.storageLocation ?? "",
      supplierId: item.supplierId ?? "",
      kitchenId: item.kitchenId ?? "",
      expiryDate: toDateInputValue(item.expiryDate),
      tracksExpiry: item.tracksExpiry,
      imageUrl: item.image,
      cupWeightGrams: item.cupWeightGrams?.toString() ?? "",
      cupWeightPer: item.cupWeightPer ?? "cup",
      allergens: parseAllergenSet(item.allergens),
      suggestedAllergens: item.allergens === null ? suggestions.get(item.name) : undefined,
    };

    return {
      id: item.id,
      searchText: `${item.name} ${item.category} ${category(item.category)} ${item.storageLocation ?? ""} ${item.supplier?.name ?? ""}`,
      filterValues: { category: item.category, status: status.code },
      sortValues: { name: item.name, stock, newest: item.createdAt.getTime() },
      card: (
        <>
          <CatalogCardMedia
            src={item.image}
            icon={Boxes}
            overlay={
              <>
                <Badge variant="outline" className="h-10 border-transparent bg-background px-3.5 text-sm text-foreground shadow-sm">
                  {category(item.category)}
                </Badge>
                <InventoryCardActions itemId={item.id} name={item.name} unit={item.unit} currentStock={stock} initialValues={initialValues} unitLocked={unitLockedIds.has(item.id)} suppliers={supplierOptions} locations={locations} />
              </>
            }
          />
          <CatalogCardBody
            title={item.name}
            description={item.description}
            footer={
              <span className="text-base font-semibold">
                {stock} {item.unit}
              </span>
            }
            statusBadge={<Badge variant={status.variant}>{statusLabel}</Badge>}
          />
        </>
      ),
      listRow: (
        <>
          <TableCell className="px-3 py-3">
            <CatalogNameCell name={item.name} description={item.description} src={item.image} icon={Boxes} />
          </TableCell>
          <TableCell className="px-3 py-3">
            <Badge variant="outline">{category(item.category)}</Badge>
          </TableCell>
          <TableCell className="px-3 py-3 text-sm font-semibold">
            {stock} {item.unit}
          </TableCell>
          {showCosts && <TableCell className="px-3 py-3 text-sm">{item.costPerUnit !== null ? money(Number(item.costPerUnit)) : "—"}</TableCell>}
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{[item.kitchenId ? locationName.get(item.kitchenId) : null, item.storageLocation].filter(Boolean).join(" · ") || "—"}</TableCell>
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{expiry.get(item.id)?.earliest ? formatDate(expiry.get(item.id)!.earliest!, locale) : "—"}</TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex flex-wrap gap-1.5">
              <Badge variant={status.variant}>{statusLabel}</Badge>
              {expiry.get(item.id)?.expired && <Badge variant="danger">{t("expiry.expired")}</Badge>}
              {!expiry.get(item.id)?.expired && expiry.get(item.id)?.expiringSoon && <Badge variant="warning">{t("expiry.soon")}</Badge>}
            </div>
          </TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex justify-end">
              <InventoryCardActions itemId={item.id} name={item.name} unit={item.unit} currentStock={stock} initialValues={initialValues} unitLocked={unitLockedIds.has(item.id)} suppliers={supplierOptions} locations={locations} variant="plain" canEdit={canEditStock} />
            </div>
          </TableCell>
        </>
      ),
    };
  });

  const expiredItems = items.filter((i) => expiry.get(i.id)?.expired).map((i) => i.name);
  const soonItems = items.filter((i) => !expiry.get(i.id)?.expired && expiry.get(i.id)?.expiringSoon).map((i) => i.name);
  const categories = [...new Set(items.map((item) => item.category))].sort();
  const filterOptions: CatalogFilterOption[] = [
    { key: "category", allLabel: t("columns.category"), options: categories.map((c) => ({ value: c, label: category(c) })) },
    { key: "status", allLabel: t("columns.status"), options: (["in", "low", "out"] as const).map((code) => ({ value: code, label: t(`status.${code}`) })) },
  ];

  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: t("sort.newest"), key: "newest", direction: "desc" },
    { value: "name", label: t("sort.name"), key: "name" },
    { value: "stock-low", label: t("sort.stockLow"), key: "stock" },
    { value: "stock-high", label: t("sort.stockHigh"), key: "stock", direction: "desc" },
  ];
  const strong = (chunks: React.ReactNode) => <span className="font-semibold">{chunks}</span>;

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: tNav("dashboard"), href: "/dashboard" }, { label: tNav("groups.stock") }]} />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{tNav("groups.stock")}</h1>
          <p className="text-sm text-muted-foreground">{t("header.description")}</p>
        </div>
        <AddInventoryMenu suppliers={supplierOptions} locations={locations} catalog={catalog} />
      </div>
      <SectionTabs group="stock" active="/inventory" organizationId={organizationId} />

      {showCosts && (
      <p data-testid="stock-value" className="text-sm text-muted-foreground">
        {t.rich("value.line", { value: money(valuation.totalValue), strong: (chunks) => <span className="font-semibold text-foreground">{chunks}</span> })}
        {valuation.incomplete ? t("value.incomplete", { count: valuation.itemsWithUnknownCost }) : ""}
      </p>
      )}

      {(expiredItems.length > 0 || soonItems.length > 0) && (
        <div role="status" data-testid="expiry-banner" className="flex flex-col gap-1 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-warning">
          {expiredItems.length > 0 && (
            <p>{t.rich("banner.expired", { items: expiredItems.join(", "), strong })}</p>
          )}
          {soonItems.length > 0 && (
            <p>{t.rich("banner.soon", { items: soonItems.join(", "), strong })}</p>
          )}
        </div>
      )}

      <CatalogBrowser
        entries={entries}
        addTile={<AddInventoryDialog variant="tile" suppliers={supplierOptions} locations={locations} />}
        columns={[t("columns.item"), t("columns.category"), t("columns.stock"), ...(showCosts ? [t("columns.cost")] : []), t("columns.storage"), t("columns.expiry"), t("columns.status"), t("columns.actions")]}
        richList
        gridColumnsClassName={CATALOG_GRID_CLASSNAME}
        searchPlaceholder={t("search")}
        emptyLabel={t("empty")}
        filterOptions={filterOptions}
        sortOptions={sortOptions}
        defaultView="list"
      />
    </div>
  );
}
