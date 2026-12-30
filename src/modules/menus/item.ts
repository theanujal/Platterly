import { RULES, ValidationError, validateInput } from "@/lib/validation";
import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit/audit";
import { copyRecipe } from "@/modules/recipes/recipe";
import { allergenColumns, auditConfirmation, copiedAllergens } from "@/modules/allergens/dish-allergens";
import type { DishAllergensInput } from "@/modules/allergens/dish-state";
import type { Prisma } from "@/generated/prisma/client";
import {
  type FoodType,
  MenuItemOrigin,
  MenuItemBaseType,
  MenuItemPreparationMethod,
  MenuItemSpiceLevel,
  MenuItemOnionGarlic,
  MenuItemTexture,
  MenuItemTasteProfile,
} from "@/generated/prisma/enums";

/** The Additional Details fields and their built-in options. Each field also takes a kitchen's own text in `<field>Custom` (2026-12-30). */
const DETAIL_OPTIONS = {
  origin: MenuItemOrigin,
  baseType: MenuItemBaseType,
  preparationMethod: MenuItemPreparationMethod,
  spiceLevel: MenuItemSpiceLevel,
  onionGarlic: MenuItemOnionGarlic,
  texture: MenuItemTexture,
  tasteProfile: MenuItemTasteProfile,
};
export type DetailField = keyof typeof DETAIL_OPTIONS;
export const DETAIL_FIELDS = Object.keys(DETAIL_OPTIONS) as DetailField[];
export const CUSTOM_OPTION_MAX = 40;

const squash = (text: string) => text.normalize("NFD").replace(/[^a-z]/gi, "").toLowerCase();

export interface MenuItemInput {
  name: string;
  description?: string;
  image?: string | null;
  /** "library" (copied from Platterly's catalog) or "upload" (the kitchen's own file). Left out, a new picture counts as an upload. */
  imageSource?: "library" | "upload";
  foodType: FoodType;
  price: number;
  isActive?: boolean;
  /** Highlight tags: plain checkboxes. */
  isPopular?: boolean;
  isChefsSpecial?: boolean;
  isLiveCounter?: boolean;
  /** Full replacement of this item's category tags — independent of menuIds below (AJ, 2026-09-14). */
  categoryIds?: string[];
  /** Full replacement of this item's direct menu assignments — independent of categoryIds above. */
  menuIds?: string[];
  /** Additional Details (2026-09-17) — all optional, dynamically consumed by the future customer-facing menu. */
  origin?: MenuItemOrigin | null;
  baseType?: MenuItemBaseType | null;
  preparationMethod?: MenuItemPreparationMethod | null;
  spiceLevel?: MenuItemSpiceLevel | null;
  onionGarlic?: MenuItemOnionGarlic | null;
  vegFriendly?: boolean | null;
  nonVegFriendly?: boolean | null;
  texture?: MenuItemTexture | null;
  tasteProfile?: MenuItemTasteProfile | null;
  /** A kitchen's own option, used instead of the built-in one. Left out = keep what is saved; "" or null = none. */
  originCustom?: string | null;
  baseTypeCustom?: string | null;
  preparationMethodCustom?: string | null;
  spiceLevelCustom?: string | null;
  /** Needs `onionGarlic` too: whether this option contains onion or garlic (the Jain check reads it). */
  onionGarlicCustom?: string | null;
  textureCustom?: string | null;
  tasteProfileCustom?: string | null;
  keyIngredients?: string | null;
  /** W6b. Left out = keep what is saved. Ignored while the kitchen has allergens off. */
  allergens?: DishAllergensInput;
}

export class MenuItemNameTakenError extends Error {}

/**
 * A dish has a built-in option or its own text in each Additional Details field, never both. Own text that spells a
 * built-in option becomes that option; own text another dish of the kitchen already uses, case ignored, takes its spelling.
 * Onion / Garlic keeps its built-in value next to its own text, and must have one.
 */
async function settleDetails(organizationId: string, input: MenuItemInput): Promise<MenuItemInput> {
  const out = { ...input };
  const set = out as Record<string, unknown>; // `field` is a union, so typed writes would need every enum at once
  for (const field of DETAIL_FIELDS) {
    const key = `${field}Custom` as const;
    const text = input[key]?.trim();
    if (!text) {
      // A cleared own text, or a built-in pick, clears the own text. Both left out: it stays as saved.
      if (input[key] !== undefined || input[field]) set[key] = null;
      continue;
    }
    if (text.length > CUSTOM_OPTION_MAX) throw new ValidationError(`Keep "${text}" to ${CUSTOM_OPTION_MAX} characters or fewer.`);
    const builtIn = Object.values(DETAIL_OPTIONS[field]).find((value) => squash(value) === squash(text));
    if (builtIn) {
      set[field] = builtIn;
      set[key] = null;
      continue;
    }
    if (field === "onionGarlic" && !input.onionGarlic) throw new ValidationError(`Say whether "${text}" contains onion or garlic.`);
    const same = await prisma.menuItem.findFirst({
      where: { organizationId, [key]: { equals: text, mode: "insensitive" } } as Prisma.MenuItemWhereInput,
      select: { [key]: true } as Prisma.MenuItemSelect,
    });
    set[key] = (same as Record<string, string | null> | null)?.[key] ?? text;
    if (field !== "onionGarlic") set[field] = null;
  }
  return out;
}

/** Food item names are unique per business, ignoring case (AJ, 2026-10-10). `exceptId` lets an item keep its own name. */
async function assertNameFree(organizationId: string, name: string, exceptId?: string) {
  const clash = await prisma.menuItem.findFirst({
    where: { organizationId, name: { equals: name.trim(), mode: "insensitive" }, id: exceptId ? { not: exceptId } : undefined },
    select: { id: true },
  });
  if (clash) throw new MenuItemNameTakenError(`A food item named "${name.trim()}" already exists.`);
}

async function replaceItemCategories(menuItemId: string, categoryIds: string[] | undefined) {
  if (categoryIds === undefined) return;
  await prisma.menuItemCategory.deleteMany({ where: { menuItemId } });
  if (categoryIds.length === 0) return;
  await prisma.menuItemCategory.createMany({
    data: categoryIds.map((categoryId) => ({ menuItemId, categoryId })),
  });
}

async function replaceItemMenus(menuItemId: string, menuIds: string[] | undefined) {
  if (menuIds === undefined) return;
  await prisma.menuMenuItem.deleteMany({ where: { menuItemId } });
  if (menuIds.length === 0) return;
  await prisma.menuMenuItem.createMany({
    data: menuIds.map((menuId, index) => ({ menuId, menuItemId, sortOrder: index })),
  });
}

export async function createMenuItem(organizationId: string, given: MenuItemInput, actorUserId: string, copied?: ReturnType<typeof copiedAllergens>) {
  validateInput(given, RULES.menuItem);
  const input = await settleDetails(organizationId, given);
  await assertNameFree(organizationId, input.name);
  const allergens = await allergenColumns(organizationId, input.allergens, actorUserId, null, { foodType: input.foodType, onionGarlic: input.onionGarlic ?? null });
  const item = await prisma.menuItem.create({
    data: {
      organizationId,
      name: input.name,
      description: input.description,
      image: input.image,
      imageSource: input.image ? (input.imageSource ?? "upload") : null,
      foodType: input.foodType,
      price: input.price,
      isActive: input.isActive ?? true,
      origin: input.origin,
      baseType: input.baseType,
      preparationMethod: input.preparationMethod,
      spiceLevel: input.spiceLevel,
      onionGarlic: input.onionGarlic,
      isPopular: input.isPopular ?? false,
      isChefsSpecial: input.isChefsSpecial ?? false,
      isLiveCounter: input.isLiveCounter ?? false,
      vegFriendly: input.vegFriendly,
      nonVegFriendly: input.nonVegFriendly,
      texture: input.texture,
      tasteProfile: input.tasteProfile,
      originCustom: input.originCustom,
      baseTypeCustom: input.baseTypeCustom,
      preparationMethodCustom: input.preparationMethodCustom,
      spiceLevelCustom: input.spiceLevelCustom,
      onionGarlicCustom: input.onionGarlicCustom,
      textureCustom: input.textureCustom,
      tasteProfileCustom: input.tasteProfileCustom,
      keyIngredients: input.keyIngredients,
      ...allergens,
      ...copied,
    },
  });
  await replaceItemCategories(item.id, input.categoryIds);
  await replaceItemMenus(item.id, input.menuIds);

  await audit({
    organizationId,
    actorUserId,
    action: "menu_item.create",
    recordType: "MenuItem",
    recordId: item.id,
    after: JSON.parse(JSON.stringify(item)),
  });
  await auditConfirmation(organizationId, actorUserId, "MenuItem", allergens, item);

  return item;
}

export async function updateMenuItem(
  organizationId: string,
  id: string,
  given: MenuItemInput,
  actorUserId: string,
) {
  validateInput(given, RULES.menuItem);
  const input = await settleDetails(organizationId, given);
  const before = await prisma.menuItem.findFirstOrThrow({ where: { id, organizationId } });
  await assertNameFree(organizationId, input.name, id);
  const allergens = await allergenColumns(organizationId, input.allergens, actorUserId, before, { foodType: input.foodType, onionGarlic: input.onionGarlic !== undefined ? input.onionGarlic : before.onionGarlic });

  const after = await prisma.menuItem.update({
    where: { id },
    data: {
      name: input.name,
      description: input.description,
      image: input.image,
      // a different picture is one the kitchen just uploaded; the same one keeps whatever it was
      ...(input.image && input.image !== before.image ? { imageSource: input.imageSource ?? "upload" } : {}),
      ...(input.image === null ? { imageSource: null } : {}),
      foodType: input.foodType,
      price: input.price,
      isActive: input.isActive ?? before.isActive,
      origin: input.origin !== undefined ? input.origin : before.origin,
      baseType: input.baseType !== undefined ? input.baseType : before.baseType,
      preparationMethod: input.preparationMethod !== undefined ? input.preparationMethod : before.preparationMethod,
      spiceLevel: input.spiceLevel !== undefined ? input.spiceLevel : before.spiceLevel,
      onionGarlic: input.onionGarlic !== undefined ? input.onionGarlic : before.onionGarlic,
      isPopular: input.isPopular ?? before.isPopular,
      isChefsSpecial: input.isChefsSpecial ?? before.isChefsSpecial,
      isLiveCounter: input.isLiveCounter ?? before.isLiveCounter,
      vegFriendly: input.vegFriendly !== undefined ? input.vegFriendly : before.vegFriendly,
      nonVegFriendly: input.nonVegFriendly !== undefined ? input.nonVegFriendly : before.nonVegFriendly,
      texture: input.texture !== undefined ? input.texture : before.texture,
      tasteProfile: input.tasteProfile !== undefined ? input.tasteProfile : before.tasteProfile,
      // undefined = Prisma keeps the saved value
      originCustom: input.originCustom,
      baseTypeCustom: input.baseTypeCustom,
      preparationMethodCustom: input.preparationMethodCustom,
      spiceLevelCustom: input.spiceLevelCustom,
      onionGarlicCustom: input.onionGarlicCustom,
      textureCustom: input.textureCustom,
      tasteProfileCustom: input.tasteProfileCustom,
      keyIngredients: input.keyIngredients !== undefined ? input.keyIngredients : before.keyIngredients,
      ...allergens,
    },
  });
  await replaceItemCategories(id, input.categoryIds);
  await replaceItemMenus(id, input.menuIds);

  await audit({
    organizationId,
    actorUserId,
    action: "menu_item.update",
    recordType: "MenuItem",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
    after: JSON.parse(JSON.stringify(after)),
  });
  await auditConfirmation(organizationId, actorUserId, "MenuItem", allergens, after);

  return after;
}

/**
 * Hard delete (2026-09-14, replaces the old one-way `deactivateMenuItem`
 * now that the item form has a real Active checkbox — deactivating is just
 * unchecking Active and saving, which also supports reactivation, unlike
 * the old flow). Menus/categories referencing this item never dangle:
 * `MenuItemCategory`/`MenuMenuItem` both cascade (DB-level onDelete:
 * Cascade) off this row.
 */
export async function deleteMenuItem(organizationId: string, id: string, actorUserId: string) {
  const before = await prisma.menuItem.findFirstOrThrow({ where: { id, organizationId } });
  await prisma.menuItem.delete({ where: { id } });

  await audit({
    organizationId,
    actorUserId,
    action: "menu_item.delete",
    recordType: "MenuItem",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
  });
}

export type CustomDetailOption = { label: string; /** Onion / Garlic only: whether it contains onion or garlic. */ contains?: boolean };

/** The kitchen's own Additional Details options: the different texts its dishes use, per field, A–Z. */
export async function listCustomDetailOptions(organizationId: string): Promise<Record<DetailField, CustomDetailOption[]>> {
  const rows = await prisma.menuItem.findMany({
    where: { organizationId, OR: DETAIL_FIELDS.map((field) => ({ [`${field}Custom`]: { not: null } }) as Prisma.MenuItemWhereInput) },
    select: {
      originCustom: true,
      baseTypeCustom: true,
      preparationMethodCustom: true,
      spiceLevelCustom: true,
      onionGarlicCustom: true,
      textureCustom: true,
      tasteProfileCustom: true,
      onionGarlic: true,
    },
  });
  const options = Object.fromEntries(DETAIL_FIELDS.map((field) => [field, [] as CustomDetailOption[]])) as Record<DetailField, CustomDetailOption[]>;
  for (const row of rows as Record<string, string | null>[]) {
    for (const field of DETAIL_FIELDS) {
      const label = row[`${field}Custom`];
      if (!label || options[field].some((o) => o.label.toLowerCase() === label.toLowerCase())) continue;
      options[field].push(field === "onionGarlic" ? { label, contains: row.onionGarlic === "WITH_ONION_GARLIC" } : { label });
    }
  }
  for (const field of DETAIL_FIELDS) options[field].sort((a, b) => a.label.localeCompare(b.label));
  return options;
}

export async function listMenuItems(organizationId: string, filter?: { categoryId?: string; isActive?: boolean }) {
  return prisma.menuItem.findMany({
    where: {
      organizationId,
      categories: filter?.categoryId ? { some: { categoryId: filter.categoryId } } : undefined,
      isActive: filter?.isActive,
    },
    // `menus: true` (no nested include) is enough — the edit dialog only
    // needs each row's scalar `menuId`, not the related Menu record itself.
    include: { categories: { include: { category: true } }, menus: true },
    orderBy: { name: "asc" },
  });
}

export async function getMenuItem(organizationId: string, id: string) {
  return prisma.menuItem.findFirst({
    where: { id, organizationId },
    include: {
      categories: { include: { category: true } },
      menus: { include: { menu: true } },
    },
  });
}

/** Copies a food item with its category tags and menu assignments (AJ, 2026-09-30 — the card menu's Duplicate). */
export async function duplicateMenuItem(organizationId: string, id: string, actorUserId: string) {
  const source = await getMenuItem(organizationId, id);
  if (!source) throw new Error("Food item not found.");
  // Names are unique, so a second copy becomes "(Copy 2)", and so on.
  let copyName = `${source.name} (Copy)`;
  for (let n = 2; await prisma.menuItem.findFirst({ where: { organizationId, name: { equals: copyName, mode: "insensitive" } } }); n++) {
    copyName = `${source.name} (Copy ${n})`;
  }
  const copy = await createMenuItem(
    organizationId,
    {
      name: copyName,
      description: source.description ?? undefined,
      image: source.image ?? undefined,
      imageSource: source.imageSource === "library" ? "library" : undefined,
      foodType: source.foodType,
      price: Number(source.price),
      isActive: source.isActive,
      isPopular: source.isPopular,
      isChefsSpecial: source.isChefsSpecial,
      isLiveCounter: source.isLiveCounter,
      categoryIds: source.categories.map((c) => c.categoryId),
      menuIds: source.menus.map((m) => m.menuId),
      origin: source.origin,
      baseType: source.baseType,
      preparationMethod: source.preparationMethod,
      spiceLevel: source.spiceLevel,
      onionGarlic: source.onionGarlic,
      vegFriendly: source.vegFriendly,
      nonVegFriendly: source.nonVegFriendly,
      texture: source.texture,
      tasteProfile: source.tasteProfile,
      originCustom: source.originCustom,
      baseTypeCustom: source.baseTypeCustom,
      preparationMethodCustom: source.preparationMethodCustom,
      spiceLevelCustom: source.spiceLevelCustom,
      onionGarlicCustom: source.onionGarlicCustom,
      textureCustom: source.textureCustom,
      tasteProfileCustom: source.tasteProfileCustom,
      keyIngredients: source.keyIngredients,
    },
    actorUserId,
    copiedAllergens(source),
  );
  if (await prisma.recipe.count({ where: { menuItemId: id } })) await copyRecipe(organizationId, id, copy.id, actorUserId);
  return copy;
}

export async function setMenuItemActive(organizationId: string, id: string, isActive: boolean, actorUserId: string) {
  const before = await prisma.menuItem.findFirstOrThrow({ where: { id, organizationId } });
  const after = await prisma.menuItem.update({ where: { id }, data: { isActive } });
  await audit({
    organizationId,
    actorUserId,
    action: "menu_item.update",
    recordType: "MenuItem",
    recordId: id,
    before: JSON.parse(JSON.stringify(before)),
    after: JSON.parse(JSON.stringify(after)),
  });
}
