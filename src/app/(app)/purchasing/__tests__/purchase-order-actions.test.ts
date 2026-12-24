import { createElement as h, type ReactElement, type ReactNode } from "react";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { PURCHASING_NAMESPACES } from "../../inventory/inventory-namespaces";
import type { ReceiveLine } from "../_components/purchase-order-actions";

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;

/**
 * A static render cannot click. So: (1) a queued state starts at a given value (the next useState whose initial value matches
 * the head's `from`, a value or a test), (2) every setter only records what it was given, and (3) the mocked Button and
 * DrawerForm record their click and submit handlers, which the tests then call to read what the component would show.
 */
type From = unknown;
const seed = vi.hoisted(() => ({ queue: [] as { from: unknown; to: unknown }[], sets: [] as unknown[], clicks: [] as (() => unknown)[], submit: null as null | ((e: { preventDefault(): void }) => Promise<void>) }));
vi.mock("react", async (actual) => {
  const react = await actual<typeof import("react")>();
  const useState = ((init?: unknown) => {
    const head = seed.queue[0];
    const matches = head && (typeof head.from === "function" && typeof init !== "function" ? (head.from as (v: unknown) => boolean)(init) : Object.is(head.from, init));
    const [state] = react.useState(matches ? (seed.queue.shift(), head.to) : init);
    return [state, (v: unknown) => void seed.sets.push(v)];
  }) as typeof react.useState;
  return { ...react, default: { ...react, useState }, useState };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {}, replace() {}, back() {} }), usePathname: () => "/purchasing/po1" }));
vi.mock("@/lib/time/use-kitchen-today", () => ({ useKitchenToday: () => "2026-12-23" }));
vi.mock("../actions", () => ({ cancelPurchaseOrderAction: async () => ({ ok: true }), deletePurchaseOrderAction: async () => ({ ok: true }), markOrderedAction: async () => ({ ok: true }), receiveStockAction: async () => ({ ok: true }) }));
vi.mock("@/components/ui/button", () => ({
  Button: ({ onClick, children, ...rest }: { onClick?: () => unknown; children: ReactNode; render?: unknown; nativeButton?: boolean }) => {
    if (onClick) seed.clicks.push(onClick);
    return h("button", Object.fromEntries(Object.entries(rest).filter(([k]) => k !== "render" && k !== "nativeButton")), children);
  },
}));
// Dialogs and drawers open in portals that a static render leaves out: render them inline when open.
vi.mock("@/components/ui/alert-dialog", () => {
  const box = (tag: string) => ({ children }: { children?: ReactNode }) => h(tag, null, children);
  return {
    AlertDialog: ({ open, children }: { open: boolean; children: ReactNode }) => (open ? h("dialog", null, children) : null),
    AlertDialogContent: box("div"), AlertDialogHeader: box("header"), AlertDialogFooter: box("footer"), AlertDialogTitle: box("h2"), AlertDialogDescription: box("p"),
    AlertDialogCancel: box("button"),
    AlertDialogAction: box("button"),
  };
});
vi.mock("@/components/catalog/form-drawer", async (actual) => {
  const real = await actual<typeof import("@/components/catalog/form-drawer")>();
  return {
    ...real,
    FormDrawer: ({ open, title, description, children }: { open: boolean; title: string; description?: string; children: ReactNode }) => (open ? h("section", null, h("h2", null, title), description ? h("p", null, description) : null, children) : null),
    DrawerForm: (props: Parameters<typeof real.DrawerForm>[0]) => {
      seed.submit = props.onSubmit as never;
      return h(real.DrawerForm, props);
    },
  };
});

import { PurchaseOrderActions } from "../_components/purchase-order-actions";

/** Stand-in Hindi: every leaf becomes "हि·<key>" plus its ICU arguments (as in the other area tests). */
function fakeHindi(node: unknown, path: string): unknown {
  if (typeof node === "string") return [`हि·${path}`, ...(node.replace(/<\w+>|<\/\w+>/g, "").match(/\{\w+\}/g) ?? [])].join(" ");
  return Object.fromEntries(Object.entries(node as Record<string, unknown>).map(([k, v]) => [k, fakeHindi(v, `${path}.${k}`)]));
}
const HI: Messages = { ...EN, purchasing: fakeHindi(EN.purchasing, "purchasing") as Record<string, unknown>, common: fakeHindi(EN.common, "common") as Record<string, unknown> };

/** Every fixed word of the actions, dialogs and drawer, as today's source has it. */
const TODAY = [
  "Edit", "Send via WhatsApp", "Mark as ordered", "Receive remaining stock", "Receive stock", "View receipt history", "Cancel order", "Delete", "Mark this order as ordered to receive stock against it.",
  "Have you sent this purchase order to the supplier?", "is marked as ordered only after you confirm.", "WhatsApp opened with the order for", "You placed this order another way.", "You are sending it another way.", "Yes, I sent it", "Not yet", "The order is kept in the list as cancelled.", "This removes the order for good.", "Back", "Working…",
  "No WhatsApp number for", "This supplier has no phone number", "Copy order details", "Copied!", "I sent it another way", "Close",
  "Enter what arrived and what it cost.", "Add to stock", "Did everything arrive as ordered?", "Fills every quantity with what is still to arrive.", "Everything has arrived", "Received on", "Pick a date", "Invoice number (optional)", "Notes (optional)", "still to arrive", "last cost", "Quantity received", "Received", "Unit cost", "Expiry date", "(optional)", "Expiry", "Lot number (optional)", "Lot", "Unit cost is 0: why is it free?", "Free reason", "Free sample, complimentary goods…", "more than ordered. It is not added unless you authorise it.", "Authorise the extra", "Authorise extra", "Extra reason", "Why is the extra being accepted?", "Cancel",
];
const text = (html: string) => html.replace(/ class="[^"]*"/g, "").replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/\s+/g, " ");
const englishLeft = (html: string) => {
  const labels = [...html.matchAll(/(?:aria-label|placeholder)="([^"]*)"/g)].map((m) => m[1]);
  const shown = (text(html) + " " + labels.join(" ")).replace(/हि·[\w.]+/g, " ");
  return TODAY.filter((s) => new RegExp(`(^|[^A-Za-z])${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^A-Za-z]|$)`).test(shown));
};
const englishIn = (values: unknown[]) => values.filter((v): v is string => typeof v === "string").flatMap((s) => TODAY.filter((w) => s.replace(/हि·[\w.]+/g, " ").includes(w)));

const MESSAGE = "Hello Fresh Farms Traders,\nPurchase order PO-9101:\n- Sona Masoori Rice: 10 kg\nThank you";
const WA = "https://wa.me/919800000000?text=Hello";
const LINES: ReceiveLine[] = [
  { itemId: "l1", name: "Paneer", unit: "kg", remaining: 6, expiryRequired: true, lastCost: 300 },
  { itemId: "l2", name: "Paper Cups", unit: "pcs", remaining: 500, expiryRequired: false, lastCost: null },
  { itemId: "l3", name: "Done Item", unit: "kg", remaining: 0, expiryRequired: false, lastCost: 10 },
];
type Status = "DRAFT" | "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
const props = (status: Status, extra: Record<string, unknown> = {}) => ({ id: "po1", number: "PO-9101", status, receiveLines: LINES, canEdit: true, canDelete: true, supplierName: "Fresh Farms Traders", message: MESSAGE, waLink: WA, hasReceipts: false, orderPlacedOn: "2026-12-20", ...extra });
const render = (locale: Locale, status: Status, extra: Record<string, unknown> = {}, queue: { from: From; to: unknown }[] = []) => {
  Object.assign(seed, { queue: [...queue], sets: [], clicks: [], submit: null });
  const html = renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages: areaMessages(locale === "en" ? EN : HI, PURCHASING_NAMESPACES) as Messages, timeZone: "Asia/Kolkata", children: h(PurchaseOrderActions, props(status, extra)) as ReactElement })).replace(/<!-- -->/g, "");
  expect(seed.queue).toEqual([]);
  return html;
};
// PurchaseOrderActions state order: confirm, error, pending, receiveOpen, noPhoneOpen, copied.
const open = (what: "receive" | "noPhone", pending = false) => [{ from: false, to: pending }, { from: false, to: what === "receive" }, ...(what === "noPhone" ? [{ from: false, to: true }] : [])];
const isEmptyObject = (v: unknown) => !!v && typeof v === "object" && Object.keys(v as object).length === 0;
const isHeader = (v: unknown) => !!v && typeof v === "object" && "receivedDate" in (v as object);
const line = (v: Record<string, unknown>) => ({ quantity: "", unitCost: "", costNote: "", expiryDate: "", lotNumber: "", authoriseExtra: false, extraReason: "", ...v });
/** The Receive drawer with typed values (the drawer's own state: header, then lines). */
const receive = (locale: Locale, values: Record<string, ReturnType<typeof line>>, header?: Record<string, string>) =>
  render(locale, "PARTIALLY_RECEIVED", {}, [...open("receive"), ...(header ? [{ from: isHeader, to: header }] : []), { from: isEmptyObject, to: values }]);
/** The refusal a submit with these values gives. */
async function refusal(locale: Locale, values: Record<string, ReturnType<typeof line>>, header?: Record<string, string>) {
  receive(locale, values, header);
  seed.sets = [];
  await seed.submit!({ preventDefault() {} });
  return seed.sets.filter((s) => typeof s === "string").at(-1);
}
/** The confirm a button opens (the n-th clickable button). */
const confirmFrom = (n: number) => {
  seed.sets = [];
  seed.clicks[n]();
  return seed.sets.find((s) => !!s && typeof s === "object" && "title" in (s as object)) as { title: string; text: string; label: string; cancelLabel?: string };
};
const confirmDialog = (locale: Locale, c: object, pending = false) => render(locale, "DRAFT", {}, [{ from: null, to: c }, { from: false, to: pending }]);
const SRC = readFileSync(new URL("../_components/purchase-order-actions.tsx", import.meta.url), "utf8");
const REFUSAL_CASES: [Record<string, ReturnType<typeof line>>, Record<string, string>?][] = [
  [{}, { receivedDate: "", invoiceNumber: "", notes: "" }],
  [{}],
  [{ l1: line({ quantity: "2" }) }],
  [{ l1: line({ quantity: "2", unitCost: "-1" }) }],
  [{ l1: line({ quantity: "2", unitCost: "0" }) }],
  [{ l1: line({ quantity: "8", unitCost: "300" }) }],
  [{ l1: line({ quantity: "2", unitCost: "300" }) }],
];

/** Every refusal case in turn (one at a time: they share the recorded state). */
async function refusals(locale: Locale) {
  const out: unknown[] = [];
  for (const [v, hd] of REFUSAL_CASES) out.push(await refusal(locale, v, hd));
  return out;
}

describe("Order actions and the Receive stock drawer (L2 area 7, Task 5)", () => {
  beforeEach(() => vi.stubGlobal("navigator", { clipboard: { writeText: async (s: string) => void seed.sets.push({ copied: s }) } }));

  it("English stays as it is today: buttons, confirms, the no-phone dialog, the drawer, the refusals", async () => {
    const views: Record<string, string> = {
      draft: render("en", "DRAFT"),
      draftNoPhone: render("en", "DRAFT", { waLink: null }),
      ordered: render("en", "ORDERED"),
      partly: render("en", "PARTIALLY_RECEIVED"),
      received: render("en", "RECEIVED"),
      cancelled: render("en", "CANCELLED", { hasReceipts: true }),
      noPhone: render("en", "DRAFT", { waLink: null }, open("noPhone")),
      drawer: receive("en", {}),
      drawerTyped: receive("en", { l1: line({ quantity: "8", unitCost: "0", authoriseExtra: true }), l2: line({ quantity: "600" }) }),
    };
    for (const [name, html] of Object.entries(views)) expect(html).toMatchSnapshot(name);
    expect(text(views.draft)).toContain("Mark this order as ordered to receive stock against it.");
    expect(text(views.partly)).toContain("Receive remaining stock");
    expect(text(views.ordered)).toContain("Receive stock");
    expect(text(views.cancelled)).toContain("View receipt history");
    expect(text(views.noPhone)).toContain("No WhatsApp number for Fresh Farms Traders");
    expect(text(views.noPhone)).toContain("add a number in the supplier's details.");
    expect(text(views.drawer)).toContain("Receive stock — PO-9101");
    expect(text(views.drawer)).toContain("You still enter the cost and expiry date for each item.");
    expect(text(views.drawer)).toContain("Paneer (6 kg still to arrive · last cost ₹300)");
    expect(text(views.drawer)).toContain("Paper Cups (500 pcs still to arrive)");
    expect(text(views.drawer)).not.toContain("Done Item");
    expect(views.drawer).toContain('aria-label="Received Paneer"');
    expect(text(views.drawerTyped)).toContain("2 kg more than ordered. It is not added unless you authorise it.");
    expect(text(views.drawerTyped)).toContain("Authorise the extra 2 kg, booked at the cost above");
    expect(views.drawerTyped).toContain('aria-label="Extra reason Paneer"');
    expect(text(views.drawerTyped)).toContain("Unit cost is 0: why is it free?");

    render("en", "DRAFT");
    const sentWa = confirmFrom(0);
    expect(sentWa).toMatchObject({ title: "Have you sent this purchase order to the supplier?", text: "WhatsApp opened with the order for Fresh Farms Traders. PO-9101 is marked as ordered only after you confirm.", label: "Yes, I sent it", cancelLabel: "Not yet" });
    expect(confirmFrom(1).text).toBe("You placed this order another way. PO-9101 is marked as ordered only after you confirm.");
    expect(confirmFrom(2)).toMatchObject({ title: "Cancel PO-9101?", text: "The order is kept in the list as cancelled.", label: "Cancel order" });
    expect(confirmFrom(3)).toMatchObject({ title: "Delete PO-9101?", text: "This removes the order for good.", label: "Delete" });
    render("en", "DRAFT", { waLink: null }, open("noPhone"));
    const n = seed.clicks.length;
    expect(confirmFrom(n - 1).text).toBe("You are sending it another way. PO-9101 is marked as ordered only after you confirm.");
    expect(text(confirmDialog("en", confirmFrom(2)))).toContain("Cancel PO-9101? The order is kept in the list as cancelled. Back Cancel order");
    expect(text(confirmDialog("en", sentWa, true))).toContain("Not yet Working…");

    expect(await refusals("en")).toEqual([
      "Enter the date the stock was received.",
      "Enter a quantity for at least one item.",
      "Enter the unit cost paid for Paneer.",
      "The unit cost for Paneer cannot be negative.",
      "Paneer has a unit cost of 0. Say why it is free (for example a free sample).",
      "Paneer: 8 is more than the 6 still to arrive. Authorise the extra and give the reason, or enter the ordered amount.",
      "Enter an expiry date for Paneer.",
    ]);
  });

  it("the receive hint without perishables, and no English literal left for a refusal or a label", () => {
    expect(text(render("en", "ORDERED", { receiveLines: [LINES[1]] }, open("receive")))).toContain("You still enter the cost for each item.");
    expect(SRC).not.toMatch(/setError\(["`]/);
    expect(SRC).not.toMatch(/(title|text|label|cancelLabel): ["`]/);
  });

  // Review Focus 5: what goes to the supplier stays English, whatever the language.
  it("Hindi comes from the keys; the copied text, the shown message and the WhatsApp link stay as given", async () => {
    const views = {
      draft: render("hi", "DRAFT"),
      partly: render("hi", "PARTIALLY_RECEIVED"),
      cancelled: render("hi", "CANCELLED", { hasReceipts: true }),
      noPhone: render("hi", "DRAFT", { waLink: null }, open("noPhone")),
      drawer: receive("hi", {}),
      drawerTyped: receive("hi", { l1: line({ quantity: "8", unitCost: "0", authoriseExtra: true }) }),
    };
    for (const [name, html] of Object.entries(views)) expect(englishLeft(html), name).toEqual([]);
    expect(text(views.noPhone)).toContain("हि·purchasing.actions.noPhone.title Fresh Farms Traders");
    expect(views.noPhone).toContain(MESSAGE.replace(/\n/g, "\n"));
    expect(text(views.drawer)).toContain("हि·purchasing.receive.title PO-9101");
    expect(text(views.drawer)).toContain("हि·purchasing.receive.remainingCost 6 kg ₹ 300");
    expect(views.drawer).toContain("हि·purchasing.receive.quantityFor Paneer");
    expect(text(views.drawerTyped)).toContain("हि·purchasing.receive.extra 2 kg");

    render("hi", "DRAFT");
    const confirms = [0, 1, 2, 3].map(confirmFrom);
    expect(englishIn(confirms.flatMap((c) => [c.title, c.text, c.label, c.cancelLabel]))).toEqual([]);
    expect(confirms[0].text).toBe("हि·purchasing.actions.sent.textWhatsapp Fresh Farms Traders PO-9101");
    expect(englishLeft(confirmDialog("hi", confirms[2]))).toEqual([]);
    expect(englishLeft(confirmDialog("hi", confirms[0], true))).toEqual([]);

    render("hi", "DRAFT", { waLink: null }, open("noPhone"));
    seed.sets = [];
    // The dialog's buttons come after the four page buttons: Copy, then "I sent it another way".
    await seed.clicks[seed.clicks.length - 2]();
    expect(seed.sets).toContainEqual({ copied: MESSAGE });

    const refused = await refusals("hi");
    expect(englishIn(refused)).toEqual([]);
    expect(refused[5]).toBe("हि·purchasing.receive.errors.over Paneer 8 6");
  });

  it("the WhatsApp button keeps the link it was given", () => {
    expect(SRC).toMatch(/href=\{waLink\}/);
    // The copy builder sends the message prop untouched.
    expect(SRC).toMatch(/writeText\(message\)/);
    const t = createTranslator({ locale: "en", messages: EN as never, namespace: "purchasing.receive" as never }) as unknown as (k: string, v?: Record<string, unknown>) => string;
    expect(t("remaining", { remaining: "1500", unit: "kg" })).toBe("(1500 kg still to arrive)");
  });
});
