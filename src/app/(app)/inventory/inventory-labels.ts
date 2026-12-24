import { ALL_UNITS } from "@platterly/contract/units";
import type en from "../../../../packages/messages/en.json";

type UnitKey = keyof (typeof en)["stockUnit"];
type CategoryKey = keyof (typeof en)["inventoryCategory"];

/** Each `CATEGORY_OPTIONS` category's `inventoryCategory` key (the keys test checks every one is here); the stored value stays the English text (decision 3). */
export const CATEGORY_KEY: Record<string, CategoryKey> = {
  "Grains & Cereals": "grainsCereals",
  "Pulses & Lentils": "pulsesLentils",
  Flours: "flours",
  "Spices & Masalas": "spicesMasalas",
  "Oils & Ghee": "oilsGhee",
  Dairy: "dairy",
  Vegetables: "vegetables",
  Fruits: "fruits",
  "Meat & Poultry": "meatPoultry",
  Seafood: "seafood",
  "Dry Fruits & Nuts": "dryFruitsNuts",
  "Sugar & Sweeteners": "sugarSweeteners",
  Beverages: "beverages",
  "Packaging & Disposables": "packagingDisposables",
  "Cleaning Supplies": "cleaningSupplies",
  "Fuel & Gas": "fuelGas",
  Other: "other",
};

/** A stored category in the person's language: a fixed one through `t` (the `inventoryCategory` translator), anything else as stored. */
export const categoryLabel = (t: (key: CategoryKey) => string, stored: string): string => (CATEGORY_KEY[stored] ? t(CATEGORY_KEY[stored]) : stored);

/** A stored unit in the person's language (`t` = the `stockUnit` translator); a free-typed one from before the list as stored. */
export const unitLabel = (t: (key: UnitKey) => string, stored: string): string => (ALL_UNITS.includes(stored) ? t(stored as UnitKey) : stored);
