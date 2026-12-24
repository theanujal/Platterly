import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { requireActiveOrganization, requirePermission, canSee } from "@/lib/auth/require-session";
import { listMenus } from "@/modules/menus/menu";
import { listCategories } from "@/modules/menus/category";
import { TableCell } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import {
  CatalogBrowser,
  type CatalogEntry,
  type CatalogFilterOption,
  type CatalogSortOption,
} from "@/components/catalog/catalog-browser";
import { ActiveBadge, CATALOG_GRID_CLASSNAME, CatalogCardBody, CatalogCardMedia, CatalogNameCell, FoodTypeTag } from "@/components/catalog/catalog-display";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";
import { AddMenuDialog } from "./_components/add-menu-dialog";
import { MenuCardActions } from "./_components/menu-card-actions";
import { MenuReorderButtons } from "./_components/menu-reorder-buttons";
import type { MenuFormValues, AssignedCategory } from "./_components/menu-form";

export const metadata: Metadata = {
  title: "Menu Types — Caterly",
  robots: { index: false, follow: false },
};

export default async function MenusPage() {
  const { organizationId } = await requireActiveOrganization();
  // The layout checks this too, but a layout is skipped on in-section navigation, so the page holds its own check.
  await requirePermission({ menus: ["view"] }, organizationId);
  const [menus, categories, showPrices] = await Promise.all([listMenus(organizationId), listCategories(organizationId), canSee("menuPrices", organizationId)]);

  const { money } = formatFor(await getKitchenMoney(organizationId));

  const categoryOptions = categories.map((c) => ({ id: c.id, name: c.name }));
  // The order customers see the menus in on the storefront (listMenus is already sorted by it).
  const orderedIds = menus.map((m) => m.id);

  const entries: CatalogEntry[] = menus.map((menu) => {
    const assignedCategories: AssignedCategory[] = [...menu.categoryAssignments]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((a) => ({
        categoryId: a.categoryId,
        name: categories.find((c) => c.id === a.categoryId)?.name ?? "Unknown category",
        maxSelection: a.maxSelection,
      }));
    const initialValues: MenuFormValues = {
      name: menu.name,
      description: menu.description ?? "",
      imageUrl: menu.image,
      menuType: menu.menuType,
      pricePerPlate: showPrices ? menu.pricePerPlate.toString() : "",
      isActive: menu.isActive,
      childUnder5Chargeable: menu.childUnder5Chargeable,
      childUnder5Price: showPrices ? menu.childUnder5Price?.toString() ?? "" : "",
      child5To10PricingType: menu.child5To10PricingType,
      child5To10PriceValue: showPrices ? menu.child5To10PriceValue?.toString() ?? "" : "",
    };

    return {
      id: menu.id,
      searchText: `${menu.name} ${menu.description ?? ""}`,
      filterValues: { type: menu.menuType, status: menu.isActive ? "ACTIVE" : "INACTIVE" },
      sortValues: { order: menu.sortOrder, name: menu.name, ...(showPrices ? { price: Number(menu.pricePerPlate) } : {}), newest: menu.createdAt.getTime() },
      card: (
        <>
          <CatalogCardMedia
            src={menu.image}
            icon={BookOpen}
            overlay={
              <>
                <FoodTypeTag nonVeg={menu.menuType === "NON_VEGETARIAN"} onImage />
                <MenuCardActions menuId={menu.id} name={menu.name} initialValues={initialValues} categories={categoryOptions} assignedCategories={assignedCategories} />
              </>
            }
          />
          <CatalogCardBody
            title={menu.name}
            description={menu.description}
            footer={
              showPrices ? (
                <>
                  <span className="text-base font-semibold">{money(Number(menu.pricePerPlate), "exact")}</span>
                  <span className="text-xs text-muted-foreground">per plate</span>
                </>
              ) : undefined
            }
            active={menu.isActive}
          />
        </>
      ),
      listRow: (
        <>
          <TableCell className="px-3 py-3">
            <CatalogNameCell name={menu.name} description={menu.description} src={menu.image} icon={BookOpen} />
          </TableCell>
          <TableCell className="px-3 py-3">
            <FoodTypeTag nonVeg={menu.menuType === "NON_VEGETARIAN"} />
          </TableCell>
          {showPrices && (
            <TableCell className="px-3 py-3">
              <div className="flex flex-col">
                <span className="text-sm font-semibold">{money(Number(menu.pricePerPlate), "exact")}</span>
                <span className="text-xs text-muted-foreground">per plate</span>
              </div>
            </TableCell>
          )}
          <TableCell className="px-3 py-3">
            <ActiveBadge active={menu.isActive} />
          </TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex items-center justify-end gap-1">
              <MenuReorderButtons orderedIds={orderedIds} menuId={menu.id} name={menu.name} />
              <MenuCardActions menuId={menu.id} name={menu.name} initialValues={initialValues} categories={categoryOptions} assignedCategories={assignedCategories} variant="plain" />
            </div>
          </TableCell>
        </>
      ),
    };
  });

  const filterOptions: CatalogFilterOption[] = [
    {
      key: "type",
      allLabel: "Type",
      options: [
        { value: "VEGETARIAN", label: "Veg" },
        { value: "NON_VEGETARIAN", label: "Non-Veg" },
      ],
    },
    {
      key: "status",
      allLabel: "Status",
      options: [
        { value: "ACTIVE", label: "Active" },
        { value: "INACTIVE", label: "Inactive" },
      ],
    },
  ];

  const sortOptions: CatalogSortOption[] = [
    { value: "order", label: "Display Order", key: "order" },
    { value: "newest", label: "Newest First", key: "newest", direction: "desc" },
    { value: "name", label: "Name (A–Z)", key: "name" },
    ...(showPrices
      ? [
          { value: "price-low", label: "Price (Low–High)", key: "price" },
          { value: "price-high", label: "Price (High–Low)", key: "price", direction: "desc" as const },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageBreadcrumb
        items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Menu Catalog", href: "/menu-catalog" }, { label: "Menu Types" }]}
      />
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Menu Types</h1>
          <p className="text-sm text-muted-foreground">Priced, sellable menu types built from your catalog. Use the arrows to set the order customers see them in.</p>
        </div>
        <AddMenuDialog categories={categoryOptions} />
      </div>
      <Separator />

      <CatalogBrowser
        entries={entries}
        defaultView="list"
        addTile={<AddMenuDialog categories={categoryOptions} variant="tile" />}
        columns={["Menu Type", "Diet", ...(showPrices ? ["Price"] : []), "Status", ""]}
        richList
        gridColumnsClassName={CATALOG_GRID_CLASSNAME}
        searchPlaceholder="Search menu types…"
        emptyLabel="No menu types yet."
        filterOptions={filterOptions}
        sortOptions={sortOptions}
      />
    </div>
  );
}
