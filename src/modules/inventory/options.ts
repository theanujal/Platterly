/**
 * The unit and category choices for Inventory Items, shared by the form, the Excel/CSV import and the ingredient
 * catalog. Pure data and functions (no imports) so the seed script and tests can load it directly.
 */
/** The units a kitchen in India chooses from (W5 decision 1); kitchens abroad choose from ALL_UNIT_OPTIONS. */
export const UNIT_OPTIONS = [
  { value: "kg", label: "Kilogram (kg)" },
  { value: "g", label: "Gram (g)" },
  { value: "ltr", label: "Liter (ltr)" },
  { value: "ml", label: "Milliliter (ml)" },
  { value: "pcs", label: "Piece (pcs)" },
  { value: "dozen", label: "Dozen" },
  { value: "box", label: "Box" },
  { value: "packet", label: "Packet" },
  { value: "bag", label: "Bag" },
  { value: "bottle", label: "Bottle" },
] as const;

/** Every unit any kitchen can use, in the order of ALL_UNITS in packages/contract/src/units.ts (a test checks it). */
export const ALL_UNIT_OPTIONS: { value: string; label: string }[] = [
  ...UNIT_OPTIONS,
  { value: "lb", label: "Pound (lb)" },
  { value: "oz", label: "Ounce (oz)" },
  { value: "gallon", label: "Gallon" },
  { value: "quart", label: "Quart" },
  { value: "pint", label: "Pint" },
  { value: "cup", label: "Cup" },
  { value: "fl oz", label: "Fluid ounce (fl oz)" },
  { value: "tbsp", label: "Tablespoon (tbsp)" },
  { value: "tsp", label: "Teaspoon (tsp)" },
];

export const CATEGORY_OPTIONS: readonly string[] = [
  "Grains & Cereals",
  "Pulses & Lentils",
  "Flours",
  "Spices & Masalas",
  "Oils & Ghee",
  "Dairy",
  "Vegetables",
  "Fruits",
  "Meat & Poultry",
  "Seafood",
  "Dry Fruits & Nuts",
  "Sugar & Sweeteners",
  "Beverages",
  "Packaging & Disposables",
  "Cleaning Supplies",
  "Fuel & Gas",
  "Other",
];

/** Units counted in whole numbers; a low stock alert in these must be a whole number too (weights and volumes may have decimals). */
export const COUNTED_UNITS: readonly string[] = ["pcs", "dozen", "box", "packet", "bag", "bottle"];

/** The `step` for a low stock alert typed in the given base stock unit. */
export function lowStockStep(unit: string): string {
  return COUNTED_UNITS.includes(unit) ? "1" : "0.001";
}

/** Why a low stock alert is not acceptable for the base stock unit, or null when it is fine or empty. */
export function lowStockError(unit: string, raw: string | number | undefined | null): string | null {
  if (raw === undefined || raw === null || String(raw).trim() === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) return "Low stock alert must be zero or more.";
  if (value > 1_000_000_000) return "Low stock alert is too large.";
  if (COUNTED_UNITS.includes(unit) && !Number.isInteger(value)) return `Low stock alert must be a whole number for items counted in ${unit}.`;
  if (!COUNTED_UNITS.includes(unit) && Math.round(value * 1000) / 1000 !== value) return "Low stock alert can have at most 3 decimal places.";
  return null;
}

const UNIT_ALIASES: Record<string, string> = {
  kg: "kg", kgs: "kg", kilo: "kg", kilos: "kg", kilogram: "kg", kilograms: "kg",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", gr: "g",
  ltr: "ltr", l: "ltr", lt: "ltr", ltrs: "ltr", litre: "ltr", litres: "ltr", liter: "ltr", liters: "ltr",
  ml: "ml", mls: "ml", milliliter: "ml", milliliters: "ml", millilitre: "ml", millilitres: "ml",
  pcs: "pcs", pc: "pcs", piece: "pcs", pieces: "pcs", nos: "pcs", no: "pcs", unit: "pcs", units: "pcs", each: "pcs",
  dozen: "dozen", doz: "dozen", dz: "dozen",
  box: "box", boxes: "box",
  packet: "packet", packets: "packet", pkt: "packet", pkts: "packet", pack: "packet", packs: "packet",
  bag: "bag", bags: "bag", sack: "bag", sacks: "bag",
  bottle: "bottle", bottles: "bottle", btl: "bottle",
  lb: "lb", lbs: "lb", pound: "lb", pounds: "lb",
  oz: "oz", ounce: "oz", ounces: "oz",
  gallon: "gallon", gallons: "gallon", gal: "gallon", gals: "gallon",
  quart: "quart", quarts: "quart", qt: "quart", qts: "quart",
  pint: "pint", pints: "pint", pt: "pint", pts: "pint",
  cup: "cup", cups: "cup",
  "fl oz": "fl oz", floz: "fl oz", "fluid ounce": "fl oz", "fluid ounces": "fl oz",
  tbsp: "tbsp", tbsps: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
  tsp: "tsp", tsps: "tsp", teaspoon: "tsp", teaspoons: "tsp",
};
const INDIA_UNIT_VALUES: readonly string[] = UNIT_OPTIONS.map((o) => o.value);

const clean = (s: string) => s.trim().toLowerCase().replace(/[().]/g, "").replace(/\s+/g, " ");

/** "Kilogram (kg)", "KGS", "litre" -> the stored unit value, or null when it is not one of the allowed units (India's 10 unless given). */
export function normalizeUnit(raw: string, allowed: readonly string[] = INDIA_UNIT_VALUES): string | null {
  const v = clean(raw);
  const bracket = /\(([^)]+)\)/.exec(raw)?.[1];
  const unit = UNIT_ALIASES[v] ?? (bracket ? UNIT_ALIASES[clean(bracket)] : undefined);
  return unit && allowed.includes(unit) ? unit : null;
}

/** Matches a category ignoring case and "&" / "and"; null when it is not one of the allowed categories. */
export function normalizeCategory(raw: string): string | null {
  const key = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]+/g, "");
  const target = key(raw);
  return CATEGORY_OPTIONS.find((c) => key(c) === target) ?? null;
}

/** The category illustration a catalog ingredient shows (public/catalog/ingredients). */
export function ingredientImage(categoryName: string): string {
  return `/catalog/ingredients/${categoryName.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.svg`;
}
