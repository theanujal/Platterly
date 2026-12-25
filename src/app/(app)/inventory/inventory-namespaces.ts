/** The catalogs each Stock & Supplies route's client components read, on top of the shared client ones (`AreaIntl` in each `layout.tsx`). */
export const INVENTORY_NAMESPACES = ["inventory", "inventoryCategory", "stockUnit", "allergens"] as const;

export const PURCHASING_NAMESPACES = ["purchasing", "poStatus"] as const;

/** The recipe dialog also opens from the Menu Catalog, so `menu-catalog/layout.tsx` carries these too (Sharath, 2026-12-23, decision 1). */
export const RECIPES_NAMESPACES = ["recipes"] as const;

/** The dish and add-on forms also carry the allergen block (W6b). */
export const MENU_CATALOG_NAMESPACES = [...RECIPES_NAMESPACES, "allergens"] as const;
