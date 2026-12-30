import { ItemHighlightBadges } from "@/components/catalog/item-highlights";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { UtensilsCrossed } from "lucide-react";
import { requireActiveOrganization, requirePermission, sensitiveAccess } from "@/lib/auth/require-session";
import { DETAIL_FIELDS, listCustomDetailOptions, listMenuItems } from "@/modules/menus/item";
import { listCategories } from "@/modules/menus/category";
import { listMenus } from "@/modules/menus/menu";
import { usableQueues } from "@/modules/inventory/batches";
import { listInventoryItems } from "@/modules/inventory/inventory";
import { listRecipes } from "@/modules/recipes/recipe";
import { cupWeightOf, formLine } from "@/modules/recipes/recipe-math";
import { getKitchenUnits } from "@/lib/units/kitchen-units";
import { allergensOn } from "@/modules/allergens/settings";
import { dishAllergens } from "@/modules/allergens/dish-allergens";
import { EMPTY_DISH_ALLERGENS } from "@/modules/allergens/dish-state";
import { Badge } from "@/components/ui/badge";
import { TableCell } from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { ActiveBadge, CATALOG_GRID_CLASSNAME, CatalogCardBody, CatalogCardMedia, CatalogNameCell, FoodTypeTag } from "@/components/catalog/catalog-display";
import { getKitchenMoney } from "@/lib/money/kitchen-money";
import { formatFor } from "@/lib/money/format";
import { CatalogBrowser, type CatalogEntry, type CatalogFilterOption, type CatalogSortOption } from "@/components/catalog/catalog-browser";
import { AddItemDialog } from "./_components/add-item-dialog";
import { AddItemMenu } from "./_components/add-item-menu";
import { listCatalog } from "@/modules/menus/catalog/catalog";
import { ItemCardActions } from "./_components/item-card-actions";
import { KitchenDetailOptions, type ItemFormValues } from "./_components/item-form";

export const metadata: Metadata = {
  title: "Food Items — Caterly",
  robots: { index: false, follow: false },
};

export default async function ItemsPage() {
  const { organizationId } = await requireActiveOrganization();
  // The layout checks this too, but a layout is skipped on in-section navigation, so the page holds its own check.
  await requirePermission({ menus: ["view"] }, organizationId);
  // Dish prices and recipe costs are sensitive data, separate from opening the catalog (AJ, 2026-10-17).
  const prices = await sensitiveAccess(organizationId);
  const { money } = formatFor(await getKitchenMoney(organizationId));
  const [items, categories, menus, inventory, recipes, catalog, units, kitchenOptions] = await Promise.all([
    listMenuItems(organizationId),
    listCategories(organizationId),
    listMenus(organizationId),
    listInventoryItems(organizationId),
    listRecipes(organizationId),
    listCatalog(organizationId),
    getKitchenUnits(organizationId),
    listCustomDetailOptions(organizationId),
  ]);
  const allergens = (await allergensOn(organizationId)) ? await dishAllergens(organizationId) : null;
  const t = await getTranslations("allergens");
  const queues = prices.recipeCosts ? await usableQueues(organizationId, inventory.map((i) => i.id)) : new Map<string, never[]>();
  const ingredientOptions = inventory.map((i) => ({ id: i.id, name: i.name, unit: i.unit, cup: cupWeightOf(i), itemCost: prices.recipeCosts && i.costPerUnit !== null ? Number(i.costPerUnit) : null, queue: queues.get(i.id) ?? [] }));
  const recipeByItem = new Map(
    recipes.map((r) => [
      r.menuItemId,
      { yieldServings: r.yieldServings.toString(), notes: r.notes ?? "", ingredients: r.ingredients.map((i) => formLine(i, units)), status: r.status },
    ]),
  );

  const categoryOptions = categories.map((c) => ({ id: c.id, name: c.name }));
  const menuOptions = menus.map((m) => ({ id: m.id, name: m.name }));

  const entries: CatalogEntry[] = items.map((item) => {
    const allergen = allergens?.get(item.id);
    const toConfirm = allergen && !allergen.confirmed ? <Badge variant="warning">{t("toConfirm")}</Badge> : null;
    const initialValues: ItemFormValues = {
      name: item.name,
      description: item.description ?? "",
      foodType: item.foodType,
      price: prices.menuPrices ? item.price.toString() : "",
      imageUrl: item.image,
      isActive: item.isActive,
      isPopular: item.isPopular,
      isChefsSpecial: item.isChefsSpecial,
      isLiveCounter: item.isLiveCounter,
      categoryIds: item.categories.map((c) => c.categoryId),
      menuIds: item.menus.map((m) => m.menuId),
      origin: item.origin ?? "",
      baseType: item.baseType ?? "",
      preparationMethod: item.preparationMethod ?? "",
      spiceLevel: item.spiceLevel ?? "",
      onionGarlic: item.onionGarlic ?? "",
      vegFriendly: item.vegFriendly ?? false,
      nonVegFriendly: item.nonVegFriendly ?? false,
      texture: item.texture ?? "",
      tasteProfile: item.tasteProfile ?? "",
      custom: Object.fromEntries(DETAIL_FIELDS.map((field) => [field, item[`${field}Custom`] ?? ""])),
      keyIngredients: item.keyIngredients ?? "",
      allergens: allergen ? { manual: allergen.manual, labels: allergen.labels, confirmed: allergen.confirmed } : EMPTY_DISH_ALLERGENS,
      recipeAllergens: allergen?.ingredients ?? [],
    };

    return {
      id: item.id,
      searchText: `${item.name} ${item.description ?? ""} ${item.categories.map((c) => c.category.name).join(" ")}`,
      filterValues: {
        menuId: item.menus.map((m) => m.menuId),
        categoryId: item.categories.map((c) => c.categoryId),
        ...(allergen ? { allergens: allergen.confirmed ? "confirmed" : "toConfirm" } : {}),
      },
      sortValues: { name: item.name, ...(prices.menuPrices ? { price: Number(item.price) } : {}), newest: item.createdAt.getTime() },
      card: (
        <>
          <CatalogCardMedia
            src={item.image}
            icon={UtensilsCrossed}
            overlay={
              <>
                <FoodTypeTag nonVeg={item.foodType === "NON_VEGETARIAN"} onImage />
                <ItemCardActions itemId={item.id} name={item.name} initialValues={initialValues} categories={categoryOptions} menus={menuOptions} recipe={recipeByItem.get(item.id) ?? null} ingredientOptions={ingredientOptions} showRecipeCost={prices.recipeCosts} />
              </>
            }
          />
          <CatalogCardBody
            title={item.name}
            description={item.description}
            tags={
              <>
                <ItemHighlightBadges highlights={{ popular: item.isPopular, chefsSpecial: item.isChefsSpecial, liveCounter: item.isLiveCounter }} className="contents" />
                <Badge variant="outline">
                  Menus: {item.menus.length}
                </Badge>
                <Badge variant="outline">
                  Categories: {item.categories.length}
                </Badge>
                {recipeByItem.has(item.id) && <Badge variant={recipeByItem.get(item.id)?.status === "DRAFT" ? "warning" : "info"}>{recipeByItem.get(item.id)?.status === "DRAFT" ? "Draft recipe" : "Recipe"}</Badge>}
                {toConfirm}
              </>
            }
            footer={prices.menuPrices ? <span className="text-base font-semibold">{money(Number(item.price), "exact")}</span> : undefined}
            active={item.isActive}
          />
        </>
      ),
      listRow: (
        <>
          <TableCell className="px-3 py-3">
            <CatalogNameCell name={item.name} description={item.description} src={item.image} icon={UtensilsCrossed} />
          </TableCell>
          <TableCell className="px-3 py-3 text-sm text-muted-foreground">{item.categories.map((c) => c.category.name).join(", ") || "—"}</TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <FoodTypeTag nonVeg={item.foodType === "NON_VEGETARIAN"} />
              <ItemHighlightBadges highlights={{ popular: item.isPopular, chefsSpecial: item.isChefsSpecial, liveCounter: item.isLiveCounter }} className="contents" />
              {recipeByItem.has(item.id) && <Badge variant={recipeByItem.get(item.id)?.status === "DRAFT" ? "warning" : "info"}>{recipeByItem.get(item.id)?.status === "DRAFT" ? "Draft recipe" : "Recipe"}</Badge>}
              {toConfirm}
            </div>
          </TableCell>
          {prices.menuPrices && <TableCell className="px-3 py-3 text-sm font-semibold">{money(Number(item.price), "exact")}</TableCell>}
          <TableCell className="px-3 py-3">
            <ActiveBadge active={item.isActive} />
          </TableCell>
          <TableCell className="px-3 py-3">
            <div className="flex justify-end">
              <ItemCardActions itemId={item.id} name={item.name} initialValues={initialValues} categories={categoryOptions} menus={menuOptions} recipe={recipeByItem.get(item.id) ?? null} ingredientOptions={ingredientOptions} showRecipeCost={prices.recipeCosts} variant="plain" />
            </div>
          </TableCell>
        </>
      ),
    };
  });

  const filterOptions: CatalogFilterOption[] = [
    { key: "menuId", allLabel: "Menu Type", options: menuOptions.map((m) => ({ value: m.id, label: m.name })) },
    { key: "categoryId", allLabel: "Category", options: categoryOptions.map((c) => ({ value: c.id, label: c.name })) },
    ...(allergens ? [{ key: "allergens", allLabel: t("filter"), options: [{ value: "toConfirm", label: t("toConfirm") }, { value: "confirmed", label: t("confirmed") }] }] : []),
  ];

  const sortOptions: CatalogSortOption[] = [
    { value: "newest", label: "Newest First", key: "newest", direction: "desc" },
    { value: "name", label: "Name (A–Z)", key: "name" },
    ...(prices.menuPrices
      ? [
          { value: "price-low", label: "Price (Low–High)", key: "price" },
          { value: "price-high", label: "Price (High–Low)", key: "price", direction: "desc" as const },
        ]
      : []),
  ];

  return (
    <KitchenDetailOptions options={kitchenOptions}>
      <div className="flex flex-col gap-4">
        <PageBreadcrumb
          items={[{ label: "Dashboard", href: "/dashboard" }, { label: "Menu Catalog", href: "/menu-catalog" }, { label: "Food Items" }]}
        />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Food Items</h1>
            <p className="text-sm text-muted-foreground">Your reusable product catalog — the dishes caterers add to menus.</p>
          </div>
          <AddItemMenu categories={categoryOptions} menus={menuOptions} catalog={catalog} />
        </div>
        <Separator />

        <CatalogBrowser
          entries={entries}
          defaultView="list"
          addTile={<AddItemDialog categories={categoryOptions} menus={menuOptions} variant="tile" />}
          columns={["Food Item", "Category", "Type", ...(prices.menuPrices ? ["Price"] : []), "Status", ""]}
          richList
          gridColumnsClassName={CATALOG_GRID_CLASSNAME}
          searchPlaceholder="Search food items…"
          emptyLabel="No food items yet."
          filterOptions={filterOptions}
          sortOptions={sortOptions}
        />
      </div>
    </KitchenDetailOptions>
  );
}
