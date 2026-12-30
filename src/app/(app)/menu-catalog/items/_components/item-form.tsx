"use client";

import { useMenuPricesVisible } from "../../_components/menu-prices-context";
import { createContext, useContext, useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { MoneyIcon } from "@/components/ui/money-icon";
import { DescriptionField, DESCRIPTION_MAX } from "@/components/catalog/description-field";
import { Checkbox } from "@/components/ui/checkbox";
import { DrawerForm, useIsDirty } from "@/components/catalog/form-drawer";
import { ImageDropzone } from "@/components/ui/image-dropzone";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DishAllergensFields } from "@/components/allergens/dish-allergens-fields";
import { useAllergens } from "@/lib/allergens/use-allergens";
import { dishAllergensField, EMPTY_DISH_ALLERGENS, type DishAllergensValue, type RecipeAllergens } from "@/modules/allergens/dish-state";
import type { DishFacts } from "@platterly/contract/allergens";
import type { ActionResult } from "../actions";
import type { CustomDetailOption, DetailField } from "@/modules/menus/item";

const FOOD_TYPE_OPTIONS = [
  { value: "VEGETARIAN", label: "Vegetarian" },
  { value: "NON_VEGETARIAN", label: "Non-Vegetarian" },
] as const;

const ORIGIN_OPTIONS = [
  { value: "NORTH_INDIAN", label: "North Indian" },
  { value: "SOUTH_INDIAN", label: "South Indian" },
  { value: "PUNJABI", label: "Punjabi" },
  { value: "GUJARATI", label: "Gujarati" },
  { value: "BENGALI", label: "Bengali" },
  { value: "MUGHLAI", label: "Mughlai" },
  { value: "CHINESE", label: "Chinese" },
  { value: "CONTINENTAL", label: "Continental" },
  { value: "ITALIAN", label: "Italian" },
  { value: "MEXICAN", label: "Mexican" },
  { value: "THAI", label: "Thai" },
  { value: "SOUTH_EAST_ASIAN", label: "South East Asian" },
  { value: "FUSION", label: "Fusion" },
  { value: "OTHER", label: "Other" },
] as const;

const BASE_TYPE_OPTIONS = [
  { value: "GRAVY_BASED", label: "Gravy-based" },
  { value: "DRY", label: "Dry" },
  { value: "CREAM_BASED", label: "Cream-based" },
  { value: "TOMATO_BASED", label: "Tomato-based" },
  { value: "COCONUT_BASED", label: "Coconut-based" },
  { value: "YOGURT_BASED", label: "Yogurt-based" },
  { value: "CLEAR", label: "Clear" },
  { value: "OTHER", label: "Other" },
] as const;

const PREPARATION_METHOD_OPTIONS = [
  { value: "GRILLED", label: "Grilled" },
  { value: "ROASTED", label: "Roasted" },
  { value: "DEEP_FRIED", label: "Deep Fried" },
  { value: "SHALLOW_FRIED", label: "Shallow Fried" },
  { value: "STEAMED", label: "Steamed" },
  { value: "SAUTEED", label: "Sautéed" },
  { value: "BAKED", label: "Baked" },
  { value: "BOILED", label: "Boiled" },
  { value: "TANDOOR", label: "Tandoor" },
  { value: "RAW", label: "Raw" },
  { value: "SLOW_COOKED", label: "Slow Cooked" },
  { value: "OTHER", label: "Other" },
] as const;

const SPICE_LEVEL_OPTIONS = [
  { value: "NONE", label: "None" },
  { value: "MILD", label: "Mild" },
  { value: "MEDIUM", label: "Medium" },
  { value: "SPICY", label: "Spicy" },
  { value: "EXTRA_SPICY", label: "Extra Spicy" },
] as const;

const ONION_GARLIC_OPTIONS = [
  { value: "WITH_ONION_GARLIC", label: "With Onion & Garlic" },
  { value: "WITHOUT_ONION_GARLIC", label: "Without Onion & Garlic (Jain-friendly)" },
] as const;

const TEXTURE_OPTIONS = [
  { value: "CRISPY", label: "Crispy" },
  { value: "SOFT", label: "Soft" },
  { value: "CREAMY", label: "Creamy" },
  { value: "CRUNCHY", label: "Crunchy" },
  { value: "SMOOTH", label: "Smooth" },
  { value: "CHEWY", label: "Chewy" },
  { value: "JUICY", label: "Juicy" },
  { value: "FLAKY", label: "Flaky" },
  { value: "OTHER", label: "Other" },
] as const;

const TASTE_PROFILE_OPTIONS = [
  { value: "SWEET", label: "Sweet" },
  { value: "SOUR", label: "Sour" },
  { value: "SPICY", label: "Spicy" },
  { value: "TANGY", label: "Tangy" },
  { value: "SAVORY", label: "Savory" },
  { value: "BITTER", label: "Bitter" },
  { value: "UMAMI", label: "Umami" },
  { value: "MILD", label: "Mild" },
] as const;

/** The Additional Details dropdowns, in the order shown. */
const DETAIL_SELECTS: { field: DetailField; id: string; label: string; options: readonly { value: string; label: string }[] }[] = [
  { field: "origin", id: "item-origin", label: "Origin", options: ORIGIN_OPTIONS },
  { field: "baseType", id: "item-base-type", label: "Base Type", options: BASE_TYPE_OPTIONS },
  { field: "preparationMethod", id: "item-preparation-method", label: "Preparation Method", options: PREPARATION_METHOD_OPTIONS },
  { field: "spiceLevel", id: "item-spice-level", label: "Spice Level", options: SPICE_LEVEL_OPTIONS },
  { field: "onionGarlic", id: "item-onion-garlic", label: "Onion / Garlic", options: ONION_GARLIC_OPTIONS },
  { field: "texture", id: "item-texture", label: "Texture", options: TEXTURE_OPTIONS },
  { field: "tasteProfile", id: "item-taste-profile", label: "Taste Profile", options: TASTE_PROFILE_OPTIONS },
];

type KitchenOptions = Partial<Record<DetailField, CustomDetailOption[]>>;
const KitchenOptionsContext = createContext<KitchenOptions>({});

/** Hands the kitchen's own Additional Details options to every food item form inside it (2026-12-30). */
export function KitchenDetailOptions({ options, children }: { options: KitchenOptions; children: React.ReactNode }) {
  return <KitchenOptionsContext value={options}>{children}</KitchenOptionsContext>;
}

export interface ItemFormValues {
  name: string;
  description: string;
  foodType: string;
  price: string;
  imageUrl: string | null;
  isActive: boolean;
  categoryIds: string[];
  menuIds: string[];
  /** Additional Details — all optional; "" means not specified. */
  origin: string;
  baseType: string;
  preparationMethod: string;
  spiceLevel: string;
  onionGarlic: string;
  isPopular: boolean;
  isChefsSpecial: boolean;
  isLiveCounter: boolean;
  vegFriendly: boolean;
  nonVegFriendly: boolean;
  texture: string;
  tasteProfile: string;
  /** The kitchen's own option per field, used instead of the built-in one ("" or left out = none). */
  custom: Partial<Record<DetailField, string>>;
  keyIngredients: string;
  /** W6b, shown only while the kitchen works with allergens. */
  allergens: DishAllergensValue;
  /** What the saved recipe brings. Read only here. */
  recipeAllergens: RecipeAllergens[];
}

export const EMPTY_ITEM_VALUES: ItemFormValues = {
  name: "",
  description: "",
  foodType: "VEGETARIAN",
  price: "",
  imageUrl: null,
  isActive: true,
  categoryIds: [],
  menuIds: [],
  origin: "",
  baseType: "",
  preparationMethod: "",
  spiceLevel: "",
  onionGarlic: "",
  isPopular: false,
  isChefsSpecial: false,
  isLiveCounter: false,
  vegFriendly: false,
  nonVegFriendly: false,
  texture: "",
  tasteProfile: "",
  custom: {},
  keyIngredients: "",
  allergens: EMPTY_DISH_ALLERGENS,
  recipeAllergens: [],
};

interface ItemFormProps {
  initialValues?: Partial<ItemFormValues>;
  categories: { id: string; name: string }[];
  menus: { id: string; name: string }[];
  onSubmit: (formData: FormData) => Promise<ActionResult>;
  onSuccess: () => void;
  submitLabel: string;
  onCancel: () => void;
}

export function ItemForm({ initialValues, categories, menus, onSubmit, onSuccess, submitLabel, onCancel }: ItemFormProps) {
  const showPrice = useMenuPricesVisible();
  const countryAllergens = useAllergens();
  const kitchenOptions = useContext(KitchenOptionsContext);
  const [values, setValues] = useState<ItemFormValues>({ ...EMPTY_ITEM_VALUES, ...initialValues });
  const [image, setImage] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const dirty = useIsDirty({ values, image: image?.name ?? null });

  function setField<K extends keyof ItemFormValues>(key: K, value: ItemFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  const facts: DishFacts = { foodType: values.foodType as DishFacts["foodType"], onionGarlic: (values.onionGarlic || null) as DishFacts["onionGarlic"] };

  function toggle(key: "categoryIds" | "menuIds", id: string, checked: boolean) {
    setField(key, checked ? [...values[key], id] : values[key].filter((v) => v !== id));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setPending(true);

    const formData = new FormData();
    formData.set("name", values.name);
    formData.set("description", values.description);
    formData.set("foodType", values.foodType);
    formData.set("price", values.price);
    formData.set("isActive", String(values.isActive));
    for (const id of values.categoryIds) formData.append("categoryIds", id);
    for (const id of values.menuIds) formData.append("menuIds", id);
    formData.set("origin", values.origin);
    formData.set("baseType", values.baseType);
    formData.set("preparationMethod", values.preparationMethod);
    formData.set("spiceLevel", values.spiceLevel);
    formData.set("onionGarlic", values.onionGarlic);
    formData.set("isPopular", String(values.isPopular));
    formData.set("isChefsSpecial", String(values.isChefsSpecial));
    formData.set("isLiveCounter", String(values.isLiveCounter));
    formData.set("vegFriendly", String(values.vegFriendly));
    formData.set("nonVegFriendly", String(values.nonVegFriendly));
    formData.set("texture", values.texture);
    formData.set("tasteProfile", values.tasteProfile);
    for (const { field } of DETAIL_SELECTS) formData.set(`${field}Custom`, values.custom[field] ?? "");
    formData.set("keyIngredients", values.keyIngredients);
    if (countryAllergens) formData.set("allergens", dishAllergensField(values.allergens, values.recipeAllergens, facts));
    if (image) formData.set("image", image);
    else if (!values.imageUrl) formData.set("removeImage", "true");

    const result = await onSubmit(formData);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSuccess();
  }

  return (
    <DrawerForm dirty={dirty}
      onSubmit={handleSubmit}
      error={error}
      pending={pending}
      submitLabel={submitLabel}
      onCancel={onCancel}
      active={{
        id: "item-active",
        checked: values.isActive,
        onChange: (checked) => setField("isActive", checked),
        onLabel: "Active – customers can see it",
        offLabel: "Inactive – hidden from customers",
      }}
      className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="item-name">Item Name</Label>
          <IconInput icon={UtensilsCrossed} id="item-name" required value={values.name} onChange={(e) => setField("name", e.target.value)} />
        </div>
        <DescriptionField id="item-description" label="Item Description" value={values.description} onChange={(v) => setField("description", v)} max={DESCRIPTION_MAX.item} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="item-image">Image</Label>
          <ImageDropzone id="item-image" value={values.imageUrl} onFileSelect={setImage} onRemove={() => setField("imageUrl", null)} maxSizeMB={4} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="item-food-type">Veg / Non-Veg</Label>
          <Select
            items={Object.fromEntries(FOOD_TYPE_OPTIONS.map((o) => [o.value, o.label]))}
            value={values.foodType}
            onValueChange={(v) => setField("foodType", v ?? values.foodType)}
          >
            <SelectTrigger id="item-food-type" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FOOD_TYPE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {showPrice && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-price">Item Price Per Plate</Label>
            <IconInput
              icon={MoneyIcon}
              id="item-price"
              type="number"
              step="0.01"
              min="0"
              required
              value={values.price}
              onChange={(e) => setField("price", e.target.value)}
            />
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Label>Highlights</Label>
          <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-md border border-border p-3">
            {(
              [
                ["isPopular", "item-popular", "Popular"],
                ["isChefsSpecial", "item-chefs-special", "Chef's Special"],
                ["isLiveCounter", "item-live-counter", "Live Counter"],
              ] as const
            ).map(([key, id, label]) => (
              <label key={key} htmlFor={id} className="flex w-fit cursor-pointer items-center gap-2">
                <Checkbox id={id} checked={values[key]} onCheckedChange={(checked) => setField(key, checked === true)} />
                <span className="text-sm">{label}</span>
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Shown as a badge on this dish for you and for customers.</p>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Assign to Menus</Label>
          <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-border p-3">
            {menus.map((menu) => (
              <label key={menu.id} htmlFor={`item-menu-${menu.id}`} className="flex cursor-pointer items-center gap-2 py-1">
                <Checkbox
                  id={`item-menu-${menu.id}`}
                  checked={values.menuIds.includes(menu.id)}
                  onCheckedChange={(checked) => toggle("menuIds", menu.id, checked === true)}
                />
                <span className="text-sm">{menu.name}</span>
              </label>
            ))}
            {menus.length === 0 && <p className="text-sm text-muted-foreground">No menus yet — add some first.</p>}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label>Assign to Categories</Label>
          <div className="flex max-h-48 flex-col gap-1 overflow-y-auto rounded-md border border-border p-3">
            {categories.map((category) => (
              <label key={category.id} htmlFor={`item-category-${category.id}`} className="flex cursor-pointer items-center gap-2 py-1">
                <Checkbox
                  id={`item-category-${category.id}`}
                  checked={values.categoryIds.includes(category.id)}
                  onCheckedChange={(checked) => toggle("categoryIds", category.id, checked === true)}
                />
                <span className="text-sm">{category.name}</span>
              </label>
            ))}
            {categories.length === 0 && <p className="text-sm text-muted-foreground">No categories yet — add some first.</p>}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-md border border-border p-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-sm font-semibold">Additional Details</span>
          <p className="text-xs text-muted-foreground">Optional — only shown on the customer-facing menu once it&apos;s filled in.</p>
        </div>

        <div className="flex flex-col gap-4">
          {DETAIL_SELECTS.map((detail) => (
            <DetailSelect
              key={detail.field}
              {...detail}
              own={kitchenOptions[detail.field] ?? []}
              value={values[detail.field]}
              custom={values.custom[detail.field] ?? ""}
              onChange={(value, custom) => setValues((prev) => ({ ...prev, [detail.field]: value, custom: { ...prev.custom, [detail.field]: custom } }))}
            />
          ))}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="item-key-ingredients">Key Ingredients</Label>
            <Input
              id="item-key-ingredients"
              placeholder="e.g. Paneer, Tomato, Cashew"
              value={values.keyIngredients}
              onChange={(e) => setField("keyIngredients", e.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <label htmlFor="item-veg-friendly" className="flex w-fit cursor-pointer items-center gap-2">
            <Checkbox id="item-veg-friendly" checked={values.vegFriendly} onCheckedChange={(checked) => setField("vegFriendly", checked === true)} />
            <span className="text-sm font-medium">Veg Friendly</span>
          </label>
          <label htmlFor="item-nonveg-friendly" className="flex w-fit cursor-pointer items-center gap-2">
            <Checkbox id="item-nonveg-friendly" checked={values.nonVegFriendly} onCheckedChange={(checked) => setField("nonVegFriendly", checked === true)} />
            <span className="text-sm font-medium">Non-Veg Friendly</span>
          </label>
        </div>
      </div>

      {countryAllergens && (
        <div className="lg:col-span-2">
          <DishAllergensFields offered={countryAllergens} value={values.allergens} onChange={(next) => setField("allergens", next)} ingredients={values.recipeAllergens} facts={facts} />
        </div>
      )}
    </DrawerForm>
  );
}

const ADD_OWN = "__add_own";
const OWN = "own:";
const CUSTOM_MAX = 40; // the server's CUSTOM_OPTION_MAX

/**
 * One Additional Details dropdown: the built-in options, then the kitchen's own, then "+ Add your own…".
 * Onion / Garlic also stores whether an own option contains onion or garlic, so the Jain check keeps working.
 */
function DetailSelect({ field, id, label, options, own, value, custom, onChange }: {
  field: DetailField;
  id: string;
  label: string;
  options: readonly { value: string; label: string }[];
  own: CustomDetailOption[];
  value: string;
  custom: string;
  onChange: (value: string, custom: string) => void;
}) {
  const onionGarlic = field === "onionGarlic";
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [contains, setContains] = useState<boolean | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  // An option added on this dish shows in the list before it is saved.
  const ownList = custom && !own.some((o) => same(o.label, custom)) ? [...own, { label: custom, contains: value === "WITH_ONION_GARLIC" }] : own;

  function choose(option: CustomDetailOption) {
    onChange(onionGarlic ? (option.contains ? "WITH_ONION_GARLIC" : "WITHOUT_ONION_GARLIC") : "", option.label);
  }

  function pick(next: string | null) {
    // The list has no "none" item, so null only comes from the Select itself when an option added here is new to it: keep the value.
    if (next === null) return;
    if (next === ADD_OWN) {
      setAdding(true);
      setDraft("");
      setContains(null);
      setProblem(null);
      return;
    }
    const option = next.startsWith(OWN) ? ownList.find((o) => o.label === next.slice(OWN.length)) : undefined;
    if (option) choose(option);
    else onChange(next, "");
  }

  function add() {
    const text = draft.trim();
    if (!text) return setProblem("Type the option first.");
    if (text.length > CUSTOM_MAX) return setProblem(`Keep it to ${CUSTOM_MAX} characters or fewer.`);
    const builtIn = options.find((o) => same(o.label, text));
    const existing = ownList.find((o) => same(o.label, text));
    if (builtIn) onChange(builtIn.value, "");
    else if (existing) choose(existing);
    else if (onionGarlic && contains === null) return setProblem("Say whether it contains onion or garlic.");
    else onChange(onionGarlic ? (contains ? "WITH_ONION_GARLIC" : "WITHOUT_ONION_GARLIC") : "", text);
    setAdding(false);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        items={{ ...Object.fromEntries(options.map((o) => [o.value, o.label])), ...Object.fromEntries(ownList.map((o) => [OWN + o.label, o.label])), [ADD_OWN]: "+ Add your own…" }}
        value={custom ? OWN + (ownList.find((o) => same(o.label, custom))?.label ?? custom) : value}
        onValueChange={pick}
      >
        <SelectTrigger id={id} className="w-full">
          <SelectValue placeholder="Not specified" />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
          {ownList.map((option) => (
            <SelectItem key={OWN + option.label} value={OWN + option.label}>
              {option.label}
            </SelectItem>
          ))}
          <SelectItem value={ADD_OWN} className="font-medium text-primary">
            + Add your own…
          </SelectItem>
        </SelectContent>
      </Select>
      {adding && (
        <div className="flex flex-col gap-2 rounded-md border border-dashed border-border p-3">
          <div className="flex items-center gap-2">
            <Input
              aria-label={`Your own ${label.toLowerCase()} option`}
              placeholder="Type your option"
              maxLength={CUSTOM_MAX}
              value={draft}
              autoFocus
              className="min-w-0 flex-1"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
            />
            <Button type="button" size="md" onClick={add}>
              Add
            </Button>
            <Button type="button" size="md" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
          {onionGarlic && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Does it contain onion or garlic?">
              <Button type="button" size="md" variant={contains === true ? "default" : "outline"} aria-pressed={contains === true} onClick={() => setContains(true)}>
                Contains onion or garlic
              </Button>
              <Button type="button" size="md" variant={contains === false ? "default" : "outline"} aria-pressed={contains === false} onClick={() => setContains(false)}>
                No onion or garlic
              </Button>
            </div>
          )}
          {problem && <p className="text-xs text-destructive">{problem}</p>}
        </div>
      )}
    </div>
  );
}
