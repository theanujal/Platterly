import "server-only";
import { prisma } from "@/lib/db";
import { ValidationError } from "@/lib/errors";
import { bulkAddFoodItems, type BulkResult } from "@/modules/menus/import/bulk-add";

/** Platterly's master catalog. Read-only for caterers: adding creates an independent Food Item, so later edits never flow either way. */
export async function listCatalog(organizationId: string) {
  const [items, added] = await Promise.all([
    prisma.systemFoodItem.findMany({ where: { isActive: true }, orderBy: [{ categoryName: "asc" }, { sortOrder: "asc" }, { name: "asc" }] }),
    prisma.menuItem.findMany({ where: { organizationId }, select: { name: true, sourceCatalogId: true } }),
  ]);
  const names = new Set(added.map((i) => i.name.toLowerCase()));
  const sources = new Set(added.map((i) => i.sourceCatalogId).filter(Boolean));
  return items.map((i) => ({ ...i, alreadyAdded: sources.has(i.id) || names.has(i.name.toLowerCase()) }));
}

/**
 * Price starts at 0 so the caterer sets their own. The dishes go into `categoryId`, one of the kitchen's OWN categories, or into none: the library's category
 * is only for browsing and is never created in the kitchen (a kitchen may call Starters "Snacks"; Sharath, 2026-12-14).
 */
export async function addCatalogItems(organizationId: string, catalogIds: string[], actorUserId: string, categoryId: string | null = null): Promise<BulkResult> {
  const category = categoryId ? await prisma.menuCategory.findFirst({ where: { id: categoryId, organizationId }, select: { name: true } }) : null;
  if (categoryId && !category) throw new ValidationError("Choose one of your own categories.");
  const items = await prisma.systemFoodItem.findMany({ where: { id: { in: catalogIds }, isActive: true }, orderBy: { name: "asc" } });
  return bulkAddFoodItems(
    organizationId,
    items.map((i) => ({
      name: i.name,
      foodType: i.foodType,
      price: 0,
      description: i.description ?? undefined,
      // bulk-add finds the kitchen's own category by this name, so nothing new is created.
      categoryNames: category ? [category.name] : [],
      imageUrl: i.image ?? undefined,
      sourceCatalogId: i.id,
    })),
    actorUserId,
  );
}
