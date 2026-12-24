import { createElement as h, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { INVENTORY_NAMESPACES } from "../inventory-namespaces";
import type { BatchesResult } from "../actions";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

/**
 * State a static render cannot reach (the Batches load runs in an effect; the type picker and the cost box need clicks):
 * the next useState call whose initial value equals the head's `from` starts at its `to` instead.
 */
const seed = vi.hoisted(() => ({ queue: [] as { from: unknown; to: unknown }[] }));
vi.mock("react", async (actual) => {
  const react = await actual<typeof import("react")>();
  const useState = ((init?: unknown) => {
    const head = seed.queue[0];
    if (head && Object.is(head.from, init)) {
      seed.queue.shift();
      return react.useState(head.to);
    }
    return react.useState(init);
  }) as typeof react.useState;
  return { ...react, default: { ...react, useState }, useState };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {} }), usePathname: () => "/inventory" }));
vi.mock("@/components/sensitive-access", () => ({ useSensitive: () => ({ supplierCosts: true }) }));
vi.mock("@/lib/time/use-kitchen-today", () => ({ useKitchenToday: () => "2026-12-23" }));
vi.mock("../actions", () => ({ recordStockTransactionAction: async () => ({ ok: true }), listBatchesAction: async () => ({ ok: false, error: "" }), confirmBatchCostAction: async () => ({ ok: true }), setBatchStatusAction: async () => ({ ok: true }) }));
// The drawer opens in a portal that a static render leaves out: show its title, description and content inline instead.
vi.mock("@/components/catalog/form-drawer", async (actual) => ({
  ...(await actual<typeof import("@/components/catalog/form-drawer")>()),
  FormDrawer: ({ open, title, description, children }: { open: boolean; title: string; description?: string; children: React.ReactNode }) => (open ? h("section", null, h("h2", null, title), description ? h("p", null, description) : null, children) : null),
}));

import { StockTransactionDialog } from "../_components/stock-transaction-dialog";
import { BatchesDrawer } from "../_components/batches-drawer";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments and tags (as in inventory-page.test.ts). */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    const plural = node.match(/^(.*?)\{(\w+), plural,/);
    if (plural) return `${plural[1]}{${plural[2]}, plural, one {हि·${path}.one #} other {हि·${path}.other #}}`;
    const tags = [...new Set([...node.matchAll(/<(\w+)>/g)].map((m) => m[1]))];
    return [`हि·${path}`, ...tags.map((t) => `<${t}>${t}</${t}>`), ...(node.replace(/<\w+>|<\/\w+>/g, "").match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const HI: Messages = { ...EN, inventory: fakeHindi(EN.inventory, "inventory") as Record<string, unknown>, common: fakeHindi(EN.common, "common") as Record<string, unknown> };
const leaves = (o: unknown): string[] => (o && typeof o === "object" ? Object.values(o).flatMap(leaves) : [String(o)]);
const plain = (s: string) => s.replace(/<\/?\w+>/g, "");
const EN_MOVEMENT = (EN.inventory as { movement?: unknown }).movement;
const EN_BATCHES = (EN.inventory as { batches?: unknown }).batches;
/** Every fixed word of the two drawers, as today's source has it (the keys must hold the same words). */
const TODAY = [
  "Stock Movement", "Record movement", "Current stock:", "Type", "Stock In", "Stock Out", "Adjustment (+ or -)", "Quantity", "Unit cost ({symbol} per", "Cost unknown", "Why is it free?", "Free sample, complimentary goods…", "Expiry date", "(optional)", "Pick a date", "Lot number (optional)", "Note", "Cancel",
  "Batches", "Stock is used oldest batch first", "On hand", "Usable", "Expired", "Quarantined", "of this stock is not in any batch", "In the kitchen, use the batch expiring", "Use order", "Received", "Lot", "Expiry", "Unit cost", "Left", "Status", "Actions", "Opening stock", "Delivery", "Stock in", "Not recorded", "Free", "Not known", "Confirm cost", "Save cost", "Release", "Quarantine", "Used up", "Expires soon", "No stock in any batch.", "Loading…",
];

// Class names go first: some hold ">" (Tailwind variants) and would leak into the text.
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
/** English words of the two drawers still shown under the fake Hindi (text, aria-labels and placeholders). */
const englishLeft = (html: string) => {
  const labels = [...html.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]);
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return TODAY.filter((s) => new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const wrap = (el: ReactElement, locale: Locale) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(locale === "en" ? EN : HI, INVENTORY_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const render = (el: ReactElement, locale: Locale, queue: { from: unknown; to: unknown }[] = []) => {
  seed.queue = [...queue];
  const html = wrap(el, locale);
  expect(seed.queue).toEqual([]);
  return html;
};

const movement = (locale: Locale, type: "STOCK_IN" | "STOCK_OUT" | "ADJUSTMENT", opts: { free?: boolean; tracksExpiry?: boolean; quantity?: string } = {}) =>
  render(
    h(StockTransactionDialog, { open: true, onOpenChange: () => {}, itemId: "i1", name: "Paneer", unit: "kg", currentStock: 6, tracksExpiry: opts.tracksExpiry ?? false }),
    locale,
    // type, quantity, note, unitCost
    [{ from: "STOCK_IN", to: type }, { from: "", to: opts.quantity ?? "" }, { from: "", to: "" }, { from: "", to: opts.free ? "0" : "" }],
  );

const batch = (id: string, extra: Record<string, unknown>) => ({ id, source: "RECEIPT", state: "usable", expiringSoon: false, fifoRank: null, originalQuantity: 10, remainingQuantity: 4, unitCost: 300, receivedDate: "2026-12-01", expiryDate: null, lotNumber: null, costNote: null, expiryMissing: false, ...extra });
const DATA: BatchesResult = {
  ok: true,
  recommendedBatchId: "b3",
  position: { stockCount: 12.5, usable: 6, expired: 2, quarantined: 3, unbatched: 1.5 },
  batches: [
    batch("b1", { source: "OPENING", fifoRank: 1, unitCost: null, receivedDate: null, expiryMissing: true }),
    batch("b2", { source: "STOCK_IN", fifoRank: 2, unitCost: 0, costNote: "free sample", lotNumber: "LOT-7", expiryDate: "2027-01-10" }),
    batch("b3", { source: "ADJUSTMENT", fifoRank: 3, expiringSoon: true, expiryDate: "2026-12-26" }),
    batch("b4", { state: "quarantined", lotNumber: "Q-1", expiryDate: "2027-02-01" }),
    batch("b5", { state: "expired", unitCost: null, expiryDate: "2026-12-21" }),
    batch("b6", { state: "empty" }),
  ],
} as BatchesResult;
const EMPTY: BatchesResult = { ok: true, recommendedBatchId: null, position: { stockCount: 0, usable: 0, expired: 0, quarantined: 0, unbatched: 0 }, batches: [] };
// data, busy, error, confirming
const batches = (locale: Locale, data: BatchesResult | null, confirming: unknown = null) =>
  render(h(BatchesDrawer, { open: true, onOpenChange: () => {}, itemId: "i3", name: "Paneer", unit: "kg", canEdit: true }), locale, data ? [{ from: null, to: data }, { from: null, to: null }, { from: null, to: null }, { from: null, to: confirming }] : []);
const ALL = (locale: Locale) => [
  movement(locale, "STOCK_IN"),
  movement(locale, "STOCK_IN", { free: true, tracksExpiry: true }),
  movement(locale, "STOCK_OUT"),
  movement(locale, "ADJUSTMENT", { quantity: "2" }),
  movement(locale, "ADJUSTMENT", { quantity: "-2" }),
  batches(locale, null),
  batches(locale, DATA),
  batches(locale, DATA, { id: "b5", cost: "0", note: "" }),
  batches(locale, EMPTY),
];
const SRC = ["stock-transaction-dialog.tsx", "batches-drawer.tsx"].map((f) => readFileSync(new URL(`../_components/${f}`, import.meta.url), "utf8"));

describe("Stock movement and Batches drawers (L2 area 7, Task 3)", () => {
  it("English stays as it is today", () => {
    const all = ALL("en");
    all.forEach((html, i) => expect(html).toMatchSnapshot(`view ${i}`));
    for (const s of ["Stock Movement — Paneer", "Current stock: 6 kg", "Quantity (kg)", "Unit cost (₹ per kg)", "Cost unknown (it can be confirmed later from the item's Batches)", "Expiry date (optional)", "Lot number (optional)", "Record movement"]) expect(text(all[0])).toContain(s);
    expect(text(all[1])).toContain("Expiry date Pick a date");
    expect(text(all[1])).toContain("Why is it free?");
    expect(text(all[3])).toContain("Adjustment (+ or -) (kg)");
    expect(text(all[4])).not.toContain("Expiry date");
    for (const s of ["Batches — Paneer", "On hand 12.5 kg", "1.5 kg of this stock is not in any batch (its cost and expiry are not known). It is used first.", "In the kitchen, use the batch expiring 26 Dec 2026 first.", "Opening stock", "Free: free sample", "Not recorded", "Not known", "Confirm cost", "Release", "Quarantine", "Expires soon", "4 of 10 kg"]) expect(text(all[6])).toContain(s);
    expect(all[6]).toContain('aria-label="Confirm cost of batch b1"');
    expect(all[6]).toContain('aria-label="Release batch Q-1"');
    expect(all[6]).toContain('aria-label="Quarantine batch LOT-7"');
    expect(all[7]).toContain('aria-label="Why is it free?"');
    expect(text(all[7])).toContain("Save cost Cancel");
    expect(text(all[8])).toContain("No stock in any batch.");
  });

  it("the keys hold today's English words", () => {
    const words = [...leaves(EN_MOVEMENT), ...leaves(EN_BATCHES)].map(plain).join(" | ");
    for (const s of TODAY.filter((w) => w !== "Cancel")) expect(words).toContain(s);
  });

  it("the client refusals come from keys, not English literals", () => {
    for (const src of SRC) expect(src).not.toMatch(/setError\("/);
    for (const src of SRC) expect(src).not.toMatch(/"en-IN"/);
  });

  it("Hindi comes from the keys; typed text, numbers and the type values stay", () => {
    const all = ALL("hi");
    all.forEach((html, i) => expect(englishLeft(html), `view ${i}`).toEqual([]));
    for (const s of ["हि·inventory.movement.title Paneer", "हि·inventory.movement.types.STOCK_IN", "हि·inventory.movement.quantity kg", "हि·inventory.movement.unitCost ₹ kg", "हि·inventory.movement.expiryOptional", "हि·inventory.movement.lot", "हि·inventory.movement.submit", "हि·common.cancel"]) expect(text(all[0])).toContain(s);
    expect(all[0]).toContain("हि·inventory.movement.pickDate");
    expect(text(all[3])).toContain("हि·inventory.movement.adjustment kg");
    for (const s of ["हि·inventory.batches.title Paneer", "हि·inventory.batches.position.onHand", "हि·inventory.batches.unbatched 1.5 kg", "हि·inventory.batches.source.OPENING", "हि·inventory.batches.state.soon", "हि·inventory.batches.state.quarantined", "हि·inventory.batches.state.expired", "हि·inventory.batches.freeNote free sample", "हि·inventory.batches.left 10 kg", "LOT-7", "free sample"]) expect(text(all[6])).toContain(s);
    expect(all[6]).toContain("हि·inventory.batches.confirmCostFor b1");
    expect(all[6]).toContain("हि·inventory.batches.releaseFor Q-1");
    expect(all[6]).toContain("हि·inventory.batches.quarantineFor LOT-7");
    const hiDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    expect(text(all[6])).toContain(`हि·inventory.batches.fefo ${hiDate("2026-12-26")}`);
    expect(text(all[6])).toContain(hiDate("2026-12-01"));
    // The picker's value stays the stored type code.
    expect(all[2]).toContain("STOCK_OUT");
  });
});
