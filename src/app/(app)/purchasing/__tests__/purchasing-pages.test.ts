import { createElement as h, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { PURCHASING_NAMESPACES } from "../../inventory/inventory-namespaces";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

// The request's language and messages, read by the mocked next-intl/server below.
const req = vi.hoisted(() => ({ locale: "en" as Locale, messages: {} as Record<string, unknown> }));
const data = vi.hoisted(() => ({ orders: [] as unknown[], po: null as unknown, receipts: [] as unknown[], received: { value: 0, legacyQuantity: 0 }, suppliers: [] as unknown[], showCosts: true }));
/** State a static render cannot reach (the form's pending state): the next useState whose initial value equals the head's `from` starts at its `to`. */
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
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  return {
    getTranslations: async (namespace?: string) => createTranslator({ locale: req.locale, messages: req.messages as never, namespace: namespace as never }),
    getLocale: async () => req.locale,
    getTimeZone: async () => "Asia/Kolkata",
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {}, back() {} }), usePathname: () => "/purchasing", notFound: () => { throw new Error("notFound"); }, redirect: () => { throw new Error("redirect"); } }));
vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ organizationId: "org", session: { user: { id: "u" } } }),
  requirePermission: async () => {},
  hasPermission: async () => true,
  canSee: async () => data.showCosts,
}));
vi.mock("@/components/app-shell/section-tabs", () => ({ SectionTabs: () => null }));
vi.mock("@/modules/locations/active-location", () => ({ getActiveLocation: async () => ({ locationId: null, enabled: true }), assertSharedOrAtMyLocation: async () => {} }));
vi.mock("@/modules/purchasing/purchase-order", () => ({
  listPurchaseOrders: async () => data.orders,
  getPurchaseOrder: async () => data.po,
  listReceipts: async () => data.receipts,
  receivedValueOf: async () => data.received,
  suggestReorder: async () => [],
}));
vi.mock("@/modules/suppliers/supplier", () => ({ listSupplierOptions: async () => data.suppliers, listSupplierProductMap: async () => ({ s1: ["i1", "i2"], s2: [] }) }));
vi.mock("@/modules/inventory/inventory", () => ({ listInventoryItems: async () => [{ id: "i1", name: "Sona Masoori Rice", unit: "kg" }, { id: "i2", name: "Cow Ghee", unit: "ltr" }] }));
vi.mock("../actions", () => ({ createPurchaseOrderAction: async () => ({ ok: true, id: "x" }), updatePurchaseOrderAction: async () => ({ ok: true }) }));
// The kitchen's chat buttons (W8): India's WhatsApp, as these pages had before.
vi.mock("@/lib/settings/chat-channels", () => ({ getChatChannels: async () => ({ channels: ["WHATSAPP"], phoneCode: "+91" }) }));
// The order actions (dialogs, Receive drawer) are Task 5.
vi.mock("../_components/purchase-order-actions", () => ({ PurchaseOrderActions: () => null }));

import PurchasingPage from "../page";
import NewPurchaseOrderPage from "../new/page";
import EditPurchaseOrderPage from "../[id]/edit/page";
import PurchaseOrderPage from "../[id]/page";
import { PurchaseOrderForm } from "../_components/purchase-order-form";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments and tags; plurals and selects keep their shape (the English around them is dropped). */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") {
    const plural = node.match(/^(.*?)\{(\w+), plural,/);
    if (plural) return `{${plural[2]}, plural, one {हि·${path}.a #} other {हि·${path}.b #}}`;
    const select = node.match(/^(.*?)\{(\w+), select,/);
    if (select) return `{${select[2]}, select, DRAFT {हि·${path}.a} other {हि·${path}.b}}`;
    const tags = [...new Set([...node.matchAll(/<(\w+)>/g)].map((m) => m[1]))];
    return [`हि·${path}`, ...tags.map((t) => `<${t}>${t}</${t}>`), ...(node.replace(/<\w+>|<\/\w+>/g, "").match(/\{\w+\}/g) ?? [])].join(" ");
  }
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const MOVED = ["purchasing", "poStatus", "common"] as const;
const HI: Messages = { ...EN, ...Object.fromEntries(MOVED.map((ns) => [ns, fakeHindi(EN[ns], ns)])), shell: { ...EN.shell, nav: fakeHindi(EN.shell.nav, "shell.nav") as Record<string, unknown> } };

/** Every fixed word of the four pages and the form, as today's source has it. */
const TODAY = [
  "Dashboard", "Stock & Supplies", "Purchasing", "Purchase requests and orders to your suppliers", "Reorder low stock", "New order", "Not yet priced", "received", "Order", "Supplier", "Status", "Items", "Total", "Actions", "Download PDF", "Newest First", "Order number", "Total (High–Low)", "Search orders or suppliers…", "No purchase orders", "Filter by status", "All",
  "Draft", "Ordered", "Partly received", "Received", "Cancelled",
  "New purchase order", "Saved as a draft", "Add a supplier first", "Edit",
  "Supplier:", "Item", "Unit cost", "Amount", "Order total:", "The actual cost is entered when the stock is received.", "Costs are not shown for your role.", "Received so far, at the prices paid:", "Receipt history", "Received on", "Quantity", "Expiry", "Lot", "Invoice", "Notes", "Free:", "above the order, authorised:", "was received before individual receipts were recorded",
  "Order details", "Choose a supplier", "Choose a supplier to see the items they provide.", "This supplier has no products yet.", "Choose an inventory item", "Qty", "Remove row", "Add item", "Notes (optional)", "Cancel", "Save changes", "Save as draft", "Saving…",
];

// Class names go first: some hold ">" (Tailwind variants) and would leak into the text.
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const englishLeft = (html: string) => {
  const labels = [...html.matchAll(/(?:aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1]);
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return TODAY.filter((s) => new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};

const wrap = (el: ReactElement, locale: Locale) =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(locale === "en" ? EN : HI, PURCHASING_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: el })).replace(/<!-- -->/g, "");
const setLocale = (locale: Locale) => Object.assign(req, { locale, messages: locale === "en" ? EN : HI });
const listPage = async (locale: Locale, status?: string) => (setLocale(locale), wrap(await PurchasingPage({ searchParams: Promise.resolve({ status }) }), locale));
const newPage = async (locale: Locale) => (setLocale(locale), wrap(await NewPurchaseOrderPage({ searchParams: Promise.resolve({}) }), locale));
const editPage = async (locale: Locale) => (setLocale(locale), wrap(await EditPurchaseOrderPage({ params: Promise.resolve({ id: "po3" }) }), locale));
const orderPage = async (locale: Locale) => (setLocale(locale), wrap(await PurchaseOrderPage({ params: Promise.resolve({ id: "po3" }) }), locale));
const form = (locale: Locale, values: { supplierId: string; items: { inventoryId: string; quantity: string }[] }, pending = false) => {
  seed.queue = pending ? [{ from: false, to: true }] : [];
  const html = wrap(h(PurchaseOrderForm, { poId: values.supplierId ? "po1" : undefined, suppliers: [{ id: "s1", name: "Fresh Farms Traders" }, { id: "s2", name: "Local Leaf Market" }], options: [{ id: "i1", name: "Sona Masoori Rice", unit: "kg" }, { id: "i2", name: "Cow Ghee", unit: "ltr" }], supplierProducts: { s1: ["i1", "i2"], s2: [] }, initialValues: { notes: "", ...values } }), locale);
  expect(seed.queue).toEqual([]);
  return html;
};

const line = (quantity: number, receivedQuantity: number, unitCost: number, receiptLines: { quantity: number; unitCost: number }[] = []) => ({ quantity, receivedQuantity, unitCost, receiptLines });
const ORDERS = [
  { id: "po1", number: "PO-9101", status: "DRAFT", supplier: { name: "Fresh Farms Traders" }, createdAt: new Date(Date.UTC(2026, 11, 20)), items: [line(10, 0, 55), line(2, 0, 600)] },
  { id: "po2", number: "PO-9102", status: "ORDERED", supplier: { name: "Fresh Farms Traders" }, createdAt: new Date(Date.UTC(2026, 11, 19)), items: [line(5, 0, 0)] },
  { id: "po3", number: "PO-9103", status: "PARTIALLY_RECEIVED", supplier: { name: "Fresh Farms Traders" }, createdAt: new Date(Date.UTC(2026, 11, 18)), items: [line(10, 4, 0, [{ quantity: 4, unitCost: 300 }]), line(3, 0, 0)] },
  { id: "po5", number: "PO-9105", status: "CANCELLED", supplier: { name: "Local Leaf Market" }, createdAt: new Date(Date.UTC(2026, 11, 17)), items: [line(100, 0, 2)] },
];
const item = (id: string, name: string, unit: string, quantity: number, receivedQuantity: number, unitCost: number) => ({ id, inventoryId: `inv_${id}`, quantity, receivedQuantity, unitCost, inventory: { name, unit, tracksExpiry: false, costPerUnit: 55 } });
const PO = (priced: boolean, notes: string | null) => ({ id: "po3", number: "PO-9103", status: "PARTIALLY_RECEIVED", supplierId: "s1", kitchenId: null, notes, createdAt: new Date(Date.UTC(2026, 11, 18)), supplier: { id: "s1", name: "Fresh Farms Traders", phone: "+919800000000" }, items: [item("l1", "Paneer", "kg", 10, 4, priced ? 300 : 0), item("l2", "Curd", "kg", 3, 0, priced ? 80 : 0)] });
const RECEIPTS = [
  { receivedDate: new Date(Date.UTC(2026, 11, 21)), invoiceNumber: "INV-55", lines: [
    { id: "r1", name: "Paneer", quantity: 4, unit: "kg", unitCost: 300, expiryDate: new Date(Date.UTC(2027, 0, 2)), lotNumber: "LOT-P1", costNote: null, extraQuantity: 1, extraReason: "chef asked" },
    { id: "r2", name: "Curd", quantity: 1, unit: "kg", unitCost: 0, expiryDate: null, lotNumber: null, costNote: "free sample", extraQuantity: 0, extraReason: null },
  ] },
];
const SRC = ["page.tsx", "new/page.tsx", "[id]/edit/page.tsx", "[id]/page.tsx", "_components/purchase-order-form.tsx"].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));

async function views(locale: Locale) {
  Object.assign(data, { orders: ORDERS, showCosts: true, suppliers: [{ id: "s1", name: "Fresh Farms Traders" }], received: { value: 1200, legacyQuantity: 2 }, receipts: RECEIPTS, po: PO(false, "Deliver before 9 am") });
  const out: Record<string, string> = {};
  out.list = await listPage(locale);
  out.listOrdered = await listPage(locale, "ORDERED");
  data.orders = [];
  out.emptyAll = await listPage(locale);
  out.emptyPartly = await listPage(locale, "PARTIALLY_RECEIVED");
  out.emptyDraft = await listPage(locale, "DRAFT");
  data.orders = ORDERS;
  data.showCosts = false;
  out.listNoCosts = await listPage(locale);
  out.orderNoCosts = await orderPage(locale);
  data.showCosts = true;
  out.orderUnpriced = await orderPage(locale);
  data.po = PO(true, null);
  data.received = { value: 0, legacyQuantity: 0 };
  out.orderPriced = await orderPage(locale);
  data.po = { ...PO(false, null), status: "DRAFT" };
  out.edit = await editPage(locale);
  out.newPage = await newPage(locale);
  data.suppliers = [];
  out.newNoSupplier = await newPage(locale);
  out.formEmpty = form(locale, { supplierId: "", items: [{ inventoryId: "", quantity: "" }] });
  out.formRows = form(locale, { supplierId: "s1", items: [{ inventoryId: "i1", quantity: "10" }, { inventoryId: "", quantity: "" }] }, true);
  out.formNoProducts = form(locale, { supplierId: "s2", items: [{ inventoryId: "", quantity: "" }] });
  return out;
}

describe("Purchasing list, order form, order page (L2 area 7, Task 4)", () => {
  it("English stays as it is today", async () => {
    const v = await views("en");
    for (const [name, html] of Object.entries(v)) expect(html).toMatchSnapshot(name);
    for (const s of ["Not yet priced", "₹1,200.00 received", "₹1,750.00", "No purchase orders yet."]) expect(text(v.list + v.emptyAll)).toContain(s);
    expect(v.list).toContain('aria-label="Download PDF for PO-9101"');
    expect(v.list).toContain('href="/purchasing?status=ORDERED"');
    expect(text(v.emptyPartly)).toContain("No purchase orders that are partly received.");
    expect(text(v.emptyDraft)).toContain("No purchase orders that are draft.");
    for (const s of ["Supplier: Fresh Farms Traders", "Not yet priced. The actual cost is entered when the stock is received.", "Received so far, at the prices paid: ₹1,200.00", "Receipt history", "21 Dec 2026", "2 Jan 2027", "1 kg above the order, authorised: chef asked", "Free: free sample", "2 was received before individual receipts were recorded"]) expect(text(v.orderUnpriced)).toContain(s);
    expect(text(v.orderPriced)).toContain("Order total: ₹3,240.00");
    expect(text(v.orderNoCosts)).toContain("Costs are not shown for your role.");
    expect(text(v.edit)).toContain("Edit PO-9103");
    expect(text(v.newNoSupplier)).toContain("Add a supplier first (Suppliers in the left menu).");
    expect(text(v.formEmpty)).toContain("Choose a supplier to see the items they provide.");
    expect(v.formRows).toContain('aria-label="Remove row 2"');
    expect(text(v.formRows)).toContain("Saving…");
    expect(text(v.formNoProducts)).toContain("This supplier has no products yet. Add them under Products Supplied in the supplier .");
  });

  it("the client refusals and the dropped-items notice come from keys; dates go through the locale", () => {
    for (const src of SRC) {
      expect(src).not.toMatch(/set(Error|Notice)\(["`]/);
      expect(src).not.toMatch(/"en-IN"/);
    }
    // The notice shows only after a supplier change: its English equals the old template for 1 and 2 items.
    const t = createTranslator({ locale: "en", messages: EN as never, namespace: "purchasing.form" as never }) as unknown as (key: string, values?: Record<string, unknown>) => string;
    expect(t("dropped", { count: 1 })).toBe("1 item removed because this supplier does not provide it.");
    expect(t("dropped", { count: 2 })).toBe("2 items removed because this supplier does not provide them.");
  });

  // Review Focus 1: the status pills keep the enum in the URL in every language.
  it("Hindi comes from the keys; pills keep ?status= codes; typed text, money and numbers stay", async () => {
    const v = await views("hi");
    for (const [name, html] of Object.entries(v)) expect(englishLeft(html), name).toEqual([]);
    expect(v.list).toContain('href="/purchasing?status=PARTIALLY_RECEIVED"');
    for (const s of ["हि·poStatus.DRAFT", "हि·poStatus.PARTIALLY_RECEIVED", "हि·purchasing.list.notPriced", "हि·purchasing.list.received ₹1,200.00", "हि·shell.nav.groups.stock", "PO-9101", "Fresh Farms Traders", "₹1,750.00"]) expect(text(v.list)).toContain(s);
    expect(v.list).toContain("हि·purchasing.list.pdfFor PO-9101");
    expect(text(v.emptyPartly)).toContain("हि·purchasing.list.emptyStatus.b");
    expect(text(v.emptyDraft)).toContain("हि·purchasing.list.emptyStatus.a");
    for (const s of ["हि·purchasing.order.receiptExtra 1 kg chef asked", "हि·purchasing.order.receiptFree free sample", "हि·purchasing.order.legacy 2", "हि·purchasing.order.receivedSoFar", "₹1,200.00", "LOT-P1", "INV-55", "Deliver before 9 am", "Paneer"]) expect(text(v.orderUnpriced)).toContain(s);
    const hiDate = (d: Date) => d.toLocaleDateString("hi-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    expect(text(v.orderUnpriced)).toContain(hiDate(new Date(Date.UTC(2026, 11, 21))));
    expect(text(v.edit)).toContain("हि·purchasing.edit.title PO-9103");
    expect(v.formRows).toContain("हि·purchasing.form.removeRow 2");
    expect(text(v.formRows)).toContain("हि·common.saving");
  });
});
