import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { ALLERGENS } from "@platterly/contract/allergens";
import { areaMessages } from "@/i18n/client-messages";
import { ALL_UNIT_OPTIONS, CATEGORY_OPTIONS } from "@/modules/inventory/options";
import { PO_STATUS_LABEL } from "@/modules/purchasing/po-math";
import { INVENTORY_NAMESPACES, MENU_CATALOG_NAMESPACES, PURCHASING_NAMESPACES, RECIPES_NAMESPACES } from "../inventory-namespaces";
import { CATEGORY_KEY, categoryLabel } from "../inventory-labels";

const messages = en as unknown as Record<string, Record<string, unknown>>;
const LANGS = ["te", "kn", "ta", "ml", "hi"] as const;
const AREA = ["inventory", "purchasing", "recipes", "inventoryCategory", "stockUnit"] as const;

const leaves = (o: unknown, p = ""): string[] =>
  o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [p];
const draft = (lang: string) => JSON.parse(readFileSync(join(__dirname, `../../../../../packages/messages/${lang}.json`), "utf8")) as Record<string, unknown>;

describe("inventory group text (L2 area 7)", () => {
  it("keeps the page titles", () => {
    expect(messages.inventory?.meta).toEqual({ list: "Inventory — Caterly" });
    expect(messages.purchasing?.meta).toEqual({ list: "Purchasing — Caterly", new: "New Purchase Order — Caterly", edit: "Edit Purchase Order — Caterly", order: "Purchase Order — Caterly" });
    expect(messages.recipes?.meta).toEqual({ list: "Recipes — Caterly" });
  });

  it("has no key in a draft language that English lacks", () => {
    for (const ns of AREA) {
      expect(messages, ns).toHaveProperty(ns);
      const english = new Set(leaves(messages[ns]));
      for (const lang of LANGS) expect(leaves(draft(lang)[ns] ?? {}).filter((k) => !english.has(k)), `${lang} ${ns}`).toEqual([]);
    }
  });

  // W6b: an allergen shown under a missing or shared name could hurt someone.
  it("names every allergen in every language, each with its own name", () => {
    for (const lang of ["en", ...LANGS]) {
      const names = (draft(lang).allergens as { names: Record<string, string> }).names;
      expect(Object.keys(names), lang).toEqual([...ALLERGENS]);
      expect(new Set(Object.values(names)).size, lang).toBe(ALLERGENS.length);
    }
  });

  // Decision 1 (Sharath 2026-12-23): the recipe dialog also opens from the Menu Catalog, so `recipes` rides there too.
  it("gives each route its namespaces whole, and the Menu Catalog the recipe ones", () => {
    expect(INVENTORY_NAMESPACES).toEqual(["inventory", "inventoryCategory", "stockUnit", "allergens"]);
    expect(PURCHASING_NAMESPACES).toEqual(["purchasing", "poStatus"]);
    expect(RECIPES_NAMESPACES).toEqual(["recipes"]);
    expect(MENU_CATALOG_NAMESPACES).toEqual(["recipes", "allergens"]);
    for (const list of [INVENTORY_NAMESPACES, PURCHASING_NAMESPACES, RECIPES_NAMESPACES]) {
      const picked = areaMessages(messages, list);
      for (const ns of list) expect(picked[ns], ns).toBe(messages[ns]);
    }
    expect(areaMessages(messages, PURCHASING_NAMESPACES)).not.toHaveProperty("inventory");
    expect(areaMessages(messages, RECIPES_NAMESPACES)).not.toHaveProperty("purchasing");
    const layout = readFileSync(join(__dirname, "../../menu-catalog/layout.tsx"), "utf8");
    expect(layout).toMatch(/AreaIntl namespaces=\{MENU_CATALOG_NAMESPACES\}/);
    // The supplier form opens the New Inventory Item form.
    expect(readFileSync(join(__dirname, "../../suppliers/layout.tsx"), "utf8")).toMatch(/AreaIntl namespaces=\{INVENTORY_NAMESPACES\}/);
  });

  it("matches the module data exactly", () => {
    expect(Object.values(messages.inventoryCategory)).toEqual([...CATEGORY_OPTIONS]);
    expect(Object.keys(messages.inventoryCategory)).toEqual(CATEGORY_OPTIONS.map((c) => CATEGORY_KEY[c]));
    expect(messages.stockUnit).toEqual(Object.fromEntries(ALL_UNIT_OPTIONS.map((o) => [o.value, o.label])));
    expect(messages.poStatus).toEqual(PO_STATUS_LABEL);
  });

  // Decision 3: a stored category in the list shows translated; anything else (typed in before the list, or the Platterly catalog's own) as stored.
  it("shows a fixed category through its key and any other category as stored", () => {
    const t = (key: string) => `hi:${key}`;
    expect(categoryLabel(t, "Dairy")).toBe("hi:dairy");
    expect(categoryLabel(t, "Grains & Cereals")).toBe("hi:grainsCereals");
    expect(categoryLabel(t, "Leaves (local)")).toBe("Leaves (local)");
    expect(categoryLabel(t, "")).toBe("");
  });

  // Every date in the area goes through intlLocale(locale) (switched on in Task 8).
  it.skip("leaves no en-IN date call in the area", () => {
    const roots = ["inventory", "purchasing", "recipes"].map((d) => join(__dirname, "../..", d));
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = roots
      .flatMap(walk)
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      // Money stays en-IN until W4 (`toLocaleString("en-IN", { minimumFractionDigits … })`); dates do not.
      .filter(({ line }) => /toLocaleDateString\("en-IN"|dateOnly\([^)]*"en-IN"|"en-(GB|US)"/.test(line));
    expect(offenders.map(({ f, i }) => `${f.split("/(app)/")[1]}:${i + 1}`)).toEqual([]);
  });
});
