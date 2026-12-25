import { cloneElement, createElement as h, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { INVENTORY_NAMESPACES } from "../inventory-namespaces";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

// The request's language and messages, read by the mocked next-intl/server below.
const req = vi.hoisted(() => ({ locale: "en" as Locale, messages: {} as Record<string, unknown> }));
const data = vi.hoisted(() => ({ items: [] as unknown[], expiry: new Map(), valuation: {} as Record<string, unknown> }));

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: req.locale, messages: req.messages as never, namespace: namespace as never }),
    getLocale: async () => req.locale,
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/inventory" }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ organizationId: "org", session: { user: { id: "u" } } }),
  requirePermission: async () => {},
  hasPermission: async () => true,
  canSee: async () => true,
}));
vi.mock("@/components/sensitive-access", () => ({ useSensitive: () => ({ supplierCosts: true }) }));
vi.mock("@/components/app-shell/section-tabs", () => ({ SectionTabs: () => null }));
vi.mock("@/modules/locations/active-location", () => ({ getActiveLocation: async () => ({ locationId: null, enabled: true }) }));
vi.mock("@/modules/locations/locations", () => ({ listLocations: async () => [{ id: "k1", name: "Main Kitchen" }] }));
vi.mock("@/modules/locations/scope", () => ({ sharedOrAt: () => ({}) }));
vi.mock("@/modules/inventory/inventory", () => ({ listInventoryItems: async () => data.items, lockedUnitIds: async () => new Set() }));
vi.mock("@/modules/inventory/batches", () => ({ expiryByItem: async () => data.expiry }));
vi.mock("@/modules/inventory/valuation", () => ({ valueStock: async () => data.valuation }));
vi.mock("@/modules/suppliers/supplier", () => ({ listSupplierOptions: async () => [{ id: "s1", name: "Fresh Farms Traders" }] }));
vi.mock("@/modules/library/suggest-allergens", () => ({ suggestAllergens: async () => new Map() }));
vi.mock("@/modules/inventory/catalog/catalog", () => ({ listIngredientCatalog: async () => [] }));
vi.mock("../actions", () => ({ createInventoryItemAction: async () => ({ ok: true }), updateInventoryItemAction: async () => ({ ok: true }), deleteInventoryItemAction: async () => ({ ok: true }), importInventoryItemsAction: async () => ({ ok: true }), addIngredientsAction: async () => ({ ok: true }) }));
// Drawers and menus open in portals that a static render leaves out: show their title, description and content inline instead.
vi.mock("@/components/catalog/form-drawer", async (actual) => ({
  ...(await actual<typeof import("@/components/catalog/form-drawer")>()),
  FormDrawer: ({ open, title, description, children }: { open: boolean; title: string; description?: string; children: ReactNode }) => (open ? h("section", null, h("h2", null, title), description ? h("p", null, description) : null, children) : null),
}));
vi.mock("@/components/ui/dropdown-menu", () => ({
  DropdownMenu: ({ children }: { children: ReactNode }) => h("div", null, children),
  DropdownMenuTrigger: ({ render, children }: { render: ReactElement; children: ReactNode }) => cloneElement(render, {}, children),
  DropdownMenuContent: ({ children }: { children: ReactNode }) => h("div", null, children),
  DropdownMenuItem: ({ children }: { children: ReactNode }) => h("div", null, children),
}));

import InventoryPage from "../page";
import { InventoryForm, EMPTY_INVENTORY_VALUES } from "../_components/inventory-form";
import { AddInventoryMenu } from "../_components/add-inventory-menu";
import { AddInventoryDialog } from "../_components/add-inventory-dialog";
import { EditInventoryDialog } from "../_components/edit-inventory-dialog";
import { ImportInventoryDrawer } from "../_components/import-inventory-drawer";
import { IngredientPickerDrawer } from "../_components/ingredient-picker-drawer";
import { BulkResult } from "../_components/bulk-result";
import { UnitsProvider } from "@/lib/units/use-units";
import { kitchenUnits } from "@platterly/contract/units";
import { AllergensProvider } from "@/lib/allergens/use-allergens";
import { COUNTRIES_BY_CODE } from "@platterly/contract";
import type { AllergenSet } from "@platterly/contract/allergens";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments and tags; a plural keeps its shape so the count still picks a branch. */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    const plural = node.match(/^(.*?)\{(\w+), plural,/);
    if (plural) return `${plural[1]}{${plural[2]}, plural, one {हि·${path}.one #} other {हि·${path}.other #}}`;
    const tags = [...new Set([...node.matchAll(/<(\w+)>/g)].map((m) => m[1]))];
    return [`हि·${path}`, ...tags.map((t) => `<${t}>${t}</${t}>`), ...(node.replace(/<\w+>|<\/\w+>/g, "").match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const MOVED = ["inventory", "inventoryCategory", "stockUnit"] as const;
const HI: Messages = { ...EN, ...Object.fromEntries(MOVED.map((ns) => [ns, fakeHindi(EN[ns], ns)])), shell: { ...EN.shell, nav: fakeHindi(EN.shell.nav, "shell.nav") as Record<string, unknown> } };
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const NAV = EN.shell.nav as unknown as { dashboard: string; groups: { stock: string } };
const plain = (s: string) => s.replace(/<\/?\w+>/g, "");
const CHECKED = [...leaves({ ...EN.inventory, meta: {} }).map(plain), ...leaves(EN.inventoryCategory), ...leaves(EN.stockUnit), NAV.dashboard, NAV.groups.stock];

// Class names go first: some hold ">" (Tailwind variants) and would leak into the text.
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
/** English words of the moved catalogs still shown (text and aria-labels; fake markers removed; ICU sentences skipped). */
const englishLeft = (html: string) => {
  const labels = [...html.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]);
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return CHECKED.filter((s) => !s.includes("{") && new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const wrap = (el: ReactElement, locale: Locale) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(locale === "en" ? EN : HI, INVENTORY_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
async function page(locale: Locale = "en") {
  Object.assign(req, { locale, messages: locale === "en" ? EN : HI });
  return wrap(await InventoryPage(), locale);
}

const item = (id: string, name: string, category: string, unit: string, stockCount: number, lowStockThreshold: number | null, extra: Record<string, unknown> = {}) => ({
  id, name, category, unit, stockCount, lowStockThreshold, description: null, costPerUnit: 55, storageLocation: "Dry Store", supplierId: "s1", supplier: { name: "Fresh Farms Traders" }, kitchenId: null, expiryDate: null, tracksExpiry: false, image: null, createdAt: new Date(Date.UTC(2026, 11, 1)), ...extra,
});
const ITEMS = [
  item("i1", "Sona Masoori Rice", "Grains & Cereals", "kg", 120, 20, { description: "Everyday rice", kitchenId: "k1" }),
  item("i2", "Cow Ghee", "Oils & Ghee", "ltr", 4, 5),
  item("i3", "Paneer", "Dairy", "kg", 6, 2, { tracksExpiry: true }),
  item("i4", "Curd", "Dairy", "kg", 10, 2, { tracksExpiry: true, costPerUnit: null }),
  item("i5", "Paper Cups", "Packaging & Disposables", "pcs", 0, 100),
  item("i6", "Banana Leaves", "Leaves (local)", "pcs", 300, null),
];
const EXPIRY = new Map([
  ["i3", { earliest: new Date(Date.UTC(2026, 11, 21)), expired: true, expiringSoon: false }],
  ["i4", { earliest: new Date(Date.UTC(2026, 11, 26)), expired: false, expiringSoon: true }],
]);
const set = (items: unknown[], expiry: Map<string, unknown>, valuation: Record<string, unknown>) => Object.assign(data, { items, expiry, valuation });
const ONE_UNKNOWN = { totalValue: 194582, incomplete: true, itemsWithUnknownCost: 1 };

const form = (creating: boolean, locale: Locale = "en") =>
  wrap(
    h(InventoryForm, {
      creating,
      initialValues: creating ? EMPTY_INVENTORY_VALUES : { ...EMPTY_INVENTORY_VALUES, name: "Curd", category: "Leaves (local)", unit: "kg", kitchenId: "k1" },
      suppliers: [{ id: "s1", name: "Fresh Farms Traders" }],
      locations: [{ id: "k1", name: "Main Kitchen" }],
      submitLabel: locale === "en" ? "Create item" : "हि·submit",
      onSubmit: async () => ({ ok: true as const }),
      onSuccess: () => {},
      onCancel: () => {},
    }),
    locale,
  );
const CATALOG = [
  { id: "c1", name: "Toor Dal", categoryName: "Pulses & Lentils", unit: "kg", image: "/catalog/x.jpg", alreadyAdded: false },
  { id: "c2", name: "Curd", categoryName: "Dairy", unit: "kg", image: "/catalog/y.jpg", alreadyAdded: true },
  { id: "c3", name: "Jaggery Cubes", categoryName: "Local Sweets", unit: "g", image: "/catalog/z.jpg", alreadyAdded: false },
];
const drawers = (locale: Locale = "en") => [
  wrap(h(AddInventoryMenu, { suppliers: [], locations: null, catalog: [] }), locale),
  wrap(h(AddInventoryDialog, { variant: "tile", suppliers: [], locations: null }), locale),
  wrap(h(EditInventoryDialog, { open: true, onOpenChange: () => {}, itemId: "i1", initialValues: { ...EMPTY_INVENTORY_VALUES, name: "Curd", category: "Dairy", unit: "kg" }, suppliers: [], locations: null }), locale),
  wrap(h(ImportInventoryDrawer, { open: true, onClose: () => {} }), locale),
  wrap(h(IngredientPickerDrawer, { open: true, onClose: () => {}, catalog: CATALOG }), locale),
  wrap(h(IngredientPickerDrawer, { open: true, onClose: () => {}, catalog: [] }), locale),
];
const RESULT = { ok: true as const, created: 2, skipped: [{ name: "Curd", reason: "already in your Inventory Items" }], failed: [{ name: "Salt", reason: "Unit is required." }], invalidRows: [{ row: 4, name: "Ghee", reason: "Unknown unit" }, { row: 7, name: "", reason: "Unknown category" }] };
const RESULT_ONE = { ok: true as const, created: 0, skipped: [], failed: [] };

describe("Stock page and item drawers (L2 area 7, Task 2)", () => {
  describe("English stays as it is today", () => {
    it("the page: statuses, expiry banner, stock value with 1 unknown-cost item", async () => {
      set(ITEMS, EXPIRY, ONE_UNKNOWN);
      const html = await page();
      expect(html).toMatchSnapshot();
      for (const s of ["Stock value:", "(batch cost x quantity left) · incomplete: 1 item has stock with no known cost, which is not valued", "Expired stock: Paneer.", "Expiring within 7 days: Curd. Use the batch that expires first.", "Out of Stock", "Low Stock", "In Stock", "Leaves (local)"]) expect(text(html)).toContain(s);
    });
    it("3 unknown-cost items, no expiry, nothing at all", async () => {
      set(ITEMS.slice(0, 2), new Map(), { totalValue: 0, incomplete: true, itemsWithUnknownCost: 3 });
      expect(text(await page())).toContain("3 items have stock with no known cost");
      set([], new Map(), { totalValue: 0, incomplete: false, itemsWithUnknownCost: 0 });
      expect(await page()).toMatchSnapshot("empty");
    });
    it("the item form (new and edit), the drawers and the bulk result", () => {
      expect(form(true)).toMatchSnapshot("new form");
      expect(form(false)).toMatchSnapshot("edit form");
      drawers().forEach((html, i) => expect(html).toMatchSnapshot(`drawer ${i}`));
      expect(wrap(h(BulkResult, { result: RESULT }), "en")).toMatchSnapshot("result");
      expect(wrap(h(BulkResult, { result: RESULT_ONE }), "en")).toMatchSnapshot("result none");
    });
  });

  it("the item form abroad: the cup weight, and the reason when the unit is locked (W5)", () => {
    const us = (props: Record<string, unknown>) => {
      const el = h(InventoryForm, { suppliers: [], locations: null, submitLabel: "Save", onSubmit: async () => ({ ok: true as const }), onSuccess: () => {}, onCancel: () => {}, ...props });
      return wrap(h(UnitsProvider, { value: kitchenUnits({ countryCode: "US", measurementSystem: "US_CUSTOMARY" }), children: el }), "en");
    };
    const locked = us({ unitLocked: true, initialValues: { name: "Flour", unit: "lb", cupWeightGrams: "120", cupWeightPer: "cup" } });
    expect(text(locked)).toContain("so its unit can't change");
    expect(text(locked)).toContain("Pound (lb)");
    expect(locked).toMatch(/id="inv-cup-weight"[^>]*value="120"|value="120"[^>]*id="inv-cup-weight"/);
    expect(us({ initialValues: { unit: "box" } })).not.toContain("inv-cup-weight");
    expect(form(false)).not.toContain("inv-cup-weight");
  });

  it("the item form with allergens on: every pick shown, not checked and checked with none told apart (W6b)", () => {
    const uk = (allergens: AllergenSet | null, locale: Locale = "en", suggestedAllergens?: AllergenSet) => {
      const el = h(InventoryForm, { suppliers: [], locations: null, submitLabel: "Save", onSubmit: async () => ({ ok: true as const }), onSuccess: () => {}, onCancel: () => {}, initialValues: { name: "Paneer", allergens, suggestedAllergens } });
      return wrap(h(AllergensProvider, { value: COUNTRIES_BY_CODE.GB.allergens, children: el }), locale);
    };
    const picked = text(uk({ contains: ["MILK", "EGG", "SOY", "WHEAT", "PINE_NUT"], mayContain: ["PEANUT"] }));
    for (const s of ["Milk", "Egg", "Soy", "Wheat", "Pine nut", "Peanut"]) expect(picked).toContain(s);
    expect(picked).not.toContain("Not checked yet");
    expect(text(uk(null))).toContain("Not checked yet");
    const ticked = (html: string) => html.replace(/ class="[^"]*"/g, "").match(/<[^>]*role="checkbox"[^>]*>/)![0].includes('aria-checked="true"');
    expect([uk(null), uk({ contains: [], mayContain: [] })].map(ticked)).toEqual([false, true]);
    expect(form(false)).not.toContain("allergens");
    // The library's suggestion shows only while nobody checked the item, and ticks nothing by itself.
    const milk: AllergenSet = { contains: ["MILK"], mayContain: ["SOY"] };
    const suggested = text(uk(null, "en", milk));
    for (const s of ["Suggestion: check your supplier's label", "Contains: Milk", "May contain: Soy", "Accept", "Not checked yet"]) expect(suggested.replaceAll("&#x27;", "'")).toContain(s);
    expect(text(uk({ contains: [], mayContain: [] }, "en", milk))).not.toContain("Suggestion");
  });

  // Review Focus 1: the status filter's value is a code, so it filters the same rows in every language.
  it("filters stock status by code, not by the shown label", async () => {
    set(ITEMS, EXPIRY, ONE_UNKNOWN);
    Object.assign(req, { locale: "hi", messages: HI });
    const el = (await InventoryPage()) as ReactElement<{ children: ReactElement[] }>;
    const browser = [el.props.children].flat(3).find((c) => (c as ReactElement<{ filterOptions?: unknown }>)?.props?.filterOptions) as ReactElement<{ filterOptions: { key: string; options: { value: string }[] }[]; entries: { filterValues: Record<string, string> }[] }>;
    expect(browser.props.filterOptions.find((f) => f.key === "status")!.options.map((o) => o.value)).toEqual(["in", "low", "out"]);
    expect(browser.props.entries.map((e) => e.filterValues.status)).toEqual(["in", "low", "in", "in", "out", "in"]);
    expect(browser.props.entries.map((e) => e.filterValues.category)).toEqual(ITEMS.map((i) => i.category));
  });

  describe("Hindi comes from the keys", () => {
    it("the page: no English left, plurals, categories by key, typed text kept, the date", async () => {
      set(ITEMS, EXPIRY, ONE_UNKNOWN);
      const html = await page("hi");
      expect(englishLeft(html)).toEqual([]);
      for (const s of ["हि·inventory.value.incomplete.one 1", "हि·inventory.status.out", "हि·inventory.status.low", "हि·inventory.expiry.expired", "हि·inventory.expiry.soon", "हि·inventoryCategory.dairy", "हि·inventoryCategory.grainsCereals", "हि·shell.nav.groups.stock", "हि·inventory.banner.expired", "हि·inventory.banner.soon"]) expect(text(html)).toContain(s);
      for (const kept of ["Sona Masoori Rice", "Banana Leaves", "Leaves (local)", "Dry Store", "Main Kitchen", "Everyday rice", "120 kg", "₹1,94,582.00", "Paneer", "Curd"]) expect(text(html)).toContain(kept);
      expect(html).toContain(new Date(Date.UTC(2026, 11, 21)).toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));
      set(ITEMS.slice(0, 2), new Map(), { totalValue: 0, incomplete: true, itemsWithUnknownCost: 3 });
      expect(text(await page("hi"))).toContain("हि·inventory.value.incomplete.other 3");
    });
    it("the form, the drawers and the bulk result", () => {
      for (const creating of [true, false]) {
        const html = form(creating, "hi");
        expect(englishLeft(html)).toEqual([]);
        expect(text(html)).toContain(creating ? "हि·inventory.form.categoryPlaceholder" : "Leaves (local)");
        expect(text(html)).toContain(creating ? "हि·inventory.form.unitPlaceholder" : "हि·stockUnit.kg");
      }
      const all = drawers("hi");
      for (const html of all) expect(englishLeft(html)).toEqual([]);
      for (const s of ["हि·inventory.add.button", "हि·inventory.add.catalog", "हि·inventory.add.import"]) expect(text(all[0])).toContain(s);
      expect(text(all[1])).toContain("हि·inventory.add.tileDescription");
      expect(text(all[2])).toContain("हि·inventory.edit.title");
      expect(text(all[3])).toContain("हि·inventory.import.columns");
      for (const s of ["हि·inventoryCategory.pulsesLentils", "हि·inventoryCategory.dairy", "Local Sweets", "Toor Dal", "हि·inventory.catalog.added", "हि·inventory.catalog.all"]) expect(text(all[4])).toContain(s);
      expect(all[4]).toContain("हि·inventory.catalog.select Toor Dal");
      expect(text(all[5])).toContain("हि·inventory.catalog.empty");
      const result = wrap(h(BulkResult, { result: RESULT }), "hi");
      expect(englishLeft(result)).toEqual([]);
      for (const s of ["हि·inventory.result.summary 2 1 3", "हि·inventory.result.rowNamed 4 Ghee Unknown unit", "हि·inventory.result.row 7 Unknown category", "Curd: already in your Inventory Items"]) expect(text(result)).toContain(s);
    });
  });
});
