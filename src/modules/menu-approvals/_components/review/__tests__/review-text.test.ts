import { createElement as h, type ReactElement } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { createTranslator } from "use-intl";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../packages/messages/en.json";
import hi from "../../../../../../packages/messages/hi.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "@/app/(app)/orders/orders-namespaces";
import { stageBanner } from "../approval-format";
import { ApprovalStageNotices } from "../approval-stage-notices";
import { ApprovalPricingCard } from "../approval-pricing-card";
import { CustomMenuPriceCard } from "../custom-menu-price-card";
import { ApprovalNotesCard } from "../approval-notes-card";
import { ApprovalVersionBar } from "../approval-version-bar";
import { ApprovalVersionRows } from "../approval-history-card";
import { ApprovalActionBar } from "../approval-action-bar";
import { emptyMealError } from "../use-approval-controller";
import type { NoteView, VersionView } from "../types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/orders/o1", useSearchParams: () => new URLSearchParams() }));

type Messages = Record<string, Record<string, unknown>>;
const EN = areaMessages(en as unknown as Messages, ORDERS_NAMESPACES) as Messages;
const HI_ALL = hi as unknown as Messages;
// What a Hindi page gets before the drafts land: English overlaid by the Hindi catalogs that exist (the request config does the same).
const HI: Messages = { ...EN, menuApprovalStatus: HI_ALL.menuApprovalStatus, mealType: HI_ALL.mealType };
const HI_STATUS = HI_ALL.menuApprovalStatus as Record<string, string>;

const render = (el: ReactElement, messages: Messages = EN, locale: Locale = "en") =>
  renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el }));
/** The visible text of the markup, tags dropped and entities decoded. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const whatsapp = { phone: null, customerName: "Asha", kitchenName: "FRAGEN" };
const notices = (status: Parameters<typeof stageBanner>[0], version = 2) =>
  h(ApprovalStageNotices, { status, currentVersion: version, withCustomer: false, liveUrl: null, whatsapp, venueDetailsSubmittedAt: null, lockedAt: null });

const note = (over: Partial<NoteView> = {}): NoteView => ({ id: "n1", authorType: "CUSTOMER", authorName: "Asha", body: "Less spice, please", versionNumber: 1, createdAt: new Date("2026-03-05T06:00:00Z"), ...over });
const notesCard = (notes: NoteView[]) => h(ApprovalNotesCard, { notes, noteDraft: "", onNoteDraftChange: () => {}, pending: null, onAdd: async () => true });

const version = (over: Partial<VersionView> = {}): VersionView => ({ versionNumber: 2, createdAt: new Date("2026-03-05T06:00:00Z"), sentAt: new Date("2026-03-05T06:00:00Z"), superseded: false, snapshot: null, ...over });
const versionBar = (shownVersion: VersionView | null) =>
  h(ApprovalVersionBar, { viewVersion: 7, shownVersion, versionHasDishIds: true, compareOn: false, onToggleCompare: () => {}, onBack: () => {} });

describe("menu approval review text (L2 area 4, Task 3)", () => {
  it("stageBanner gives a code and the version, not English", () => {
    expect(stageBanner("DRAFT", 1)).toBeNull();
    expect(stageBanner("FINAL_LOCKED", 1)).toBeNull();
    expect(stageBanner("CHANGES_REQUESTED", 2)).toEqual({ tone: "danger", code: "changesRequested", version: 2, hasNoteLink: true });
    expect(stageBanner("SENT_TO_CUSTOMER", 1)).toEqual({ tone: "info", code: "withCustomer", version: 1, hasNoteLink: false });
    expect(stageBanner("CUSTOMER_APPROVED", 3)).toEqual({ tone: "info", code: "customerApproved", version: 3, hasNoteLink: false });
  });

  it("renders today's three banner sentences in English", () => {
    expect(text(render(notices("SENT_TO_CUSTOMER", 2)))).toBe("Version 2 is with the customer — Awaiting Customer Approval");
    expect(text(render(notices("CUSTOMER_REVIEWING", 3)))).toBe("Version 3 is with the customer — Customer Reviewing");
    expect(text(render(notices("CHANGES_REQUESTED")))).toBe(
      "The customer requested changes. Update the menu, then send a new version for approval. View Customer Note",
    );
    expect(text(render(notices("CUSTOMER_APPROVED", 2)))).toContain(
      "The customer approved version 2. Send it to the kitchen when everything is ready, or recall it to change something.",
    );
  });

  it("puts the Hindi status name into the banner under Hindi", () => {
    const out = text(render(notices("SENT_TO_CUSTOMER", 4), HI, "hi"));
    expect(out).toContain("4");
    expect(out).toContain(HI_STATUS.SENT_TO_CUSTOMER);
  });

  it("keeps the pricing card's English exactly", () => {
    const card = (sinceLastSent: number | null, dirty = false) =>
      text(render(h(ApprovalPricingCard, { menuAmount: 8000, extrasAmount: 1000, childrenCharge: 500, chargesAndDiscount: 2000, taxLines: [], total: 11500, sinceLastSent, lastSentTotal: 10000, dirty })));
    const same = card(0, true);
    expect(same).toContain("Pricing Summary Live totals for this menu.");
    expect(same).toContain("Menu Amount ₹8,000.00 Extras & Add-ons ₹1,000.00 Children Charges ₹500.00 Charges & Discount ₹2,000.00 Grand Total ₹11,500.00");
    expect(same).toContain("Same as the last version sent.");
    expect(same).toContain("Unsaved changes. Save to update the order.");
    expect(card(1500)).toContain("+₹1,500.00 since the last version sent (₹10,000.00).");
    expect(card(-250)).toContain("−₹250.00 since the last version sent (₹10,000.00).");
  });

  it("keeps the custom price card's English exactly", () => {
    const readOnly = text(render(h(CustomMenuPriceCard, { pricePerPlate: "", onPriceChange: () => {}, quotedAmount: null, menuGuests: 1, pending: null, onSave: () => {}, canQuote: false, savedPrice: 500, withTeam: false })));
    expect(readOnly).toContain("₹500.00 per plate, ₹500.00 for 1 guests.");
    expect(readOnly).toContain("The price is locked while the menu is with the customer or approved. Recall the menu to change it.");
    const quoting = text(render(h(CustomMenuPriceCard, { pricePerPlate: "500", onPriceChange: () => {}, quotedAmount: 500000, menuGuests: 1000, pending: null, onSave: () => {}, savedPrice: null })));
    expect(quoting).toContain("Quote the price per plate");
    expect(quoting).toContain("Price per plate (₹) Save price = ₹5,00,000.00 for 1000 guests");
    expect(quoting).toContain("This menu can't be sent to the customer until a price is saved.");
  });

  it("counts the notes, names the author in the person's language and leaves what people typed alone", () => {
    expect(text(render(notesCard([note(), note({ id: "n2" })])))).toContain("View all notes (2)");
    expect(text(render(notesCard(Array.from({ length: 1000 }, (_, i) => note({ id: `n${i}` })))))).toContain("View all notes (1000)");
    expect(text(render(notesCard([note()])))).toContain("Less spice, please Customer Asha · Version 1 ·");
    const hiAuthor = { ...HI, menuApprovalReview: { ...(EN.menuApprovalReview as object), author: { CUSTOMER: "ग्राहक", KITCHEN: "किचन", TEAM: "टीम" } } };
    expect(text(render(notesCard([note()]), hiAuthor, "hi"))).toContain("ग्राहक");
    const ta = text(render(notesCard([note({ body: "குறைந்த காரம்", authorName: "ஆஷா" })]), EN, "ta"));
    expect(ta).toContain("குறைந்த காரம்");
    expect(ta).toContain("ஆஷா");
  });

  it("words the version bar with and without a sent time, and for a missing version", () => {
    expect(text(render(versionBar(version())))).toMatch(/^Viewing Version 2, sent 5 Mar 2026, \d{1,2}:\d{2}\s?(am|pm) — read only Compare with current Back to current$/i);
    expect(text(render(versionBar(version({ sentAt: null }))))).toBe("Viewing Version 2 — read only Compare with current Back to current");
    expect(text(render(versionBar(null)))).toBe("Version 7 wasn't found. Back to current");
  });

  it("labels the version rows, with the status in the person's language", () => {
    const rows = (messages: Messages, locale: Locale) =>
      text(render(h(ApprovalVersionRows, { versions: [version(), version({ versionNumber: 1, superseded: true })], currentVersion: 2, status: "SENT_TO_CUSTOMER", onOpenVersion: () => {}, onOpened: () => {} }), messages, locale));
    const out = rows(EN, "en");
    expect(out).toMatch(/^Menu versions Version 2 Current Awaiting Customer Approval Sent 5 Mar 2026, .* View version Version 1 Replaced Sent 5 Mar 2026, .* View version$/);
    expect(rows(HI, "hi")).toContain(HI_STATUS.SENT_TO_CUSTOMER);
  });

  it("keeps the action buttons' English", () => {
    const bar = (status: Parameters<typeof stageBanner>[0], extra: { editable?: boolean; withCustomer?: boolean; hasSentVersion?: boolean }) =>
      text(render(h(ApprovalActionBar, { status, hasSentVersion: false, viewingVersion: false, editable: false, withCustomer: false, pending: null, dirty: true, onSave: () => {}, onSend: () => {}, onRecall: () => {}, onApprove: () => {}, ...extra })));
    expect(bar("DRAFT", { editable: true })).toBe("Save Changes Send Menu for Approval");
    expect(bar("CHANGES_REQUESTED", { editable: true, hasSentVersion: true })).toBe("Save Changes Send Updated Menu for Approval");
    expect(bar("SENT_TO_CUSTOMER", { withCustomer: true })).toBe("Recall to Edit");
    expect(bar("CUSTOMER_APPROVED", {})).toBe("Recall to Edit Approve & Send to Kitchen");
  });

  it("names the empty meal from the meal-type catalog, lower-cased as today in English", () => {
    const tr = (messages: Messages, locale: Locale) => ({
      t: createTranslator({ locale, messages, namespace: "menuApprovalReview" as never }) as unknown as (key: string, values?: Record<string, string>) => string,
      tMeal: createTranslator({ locale, messages, namespace: "mealType" as never }) as unknown as (key: string) => string,
    });
    const entry = { mealType: "DINNER" as const, date: "2026-03-05" };
    const enT = tr(EN, "en");
    expect(emptyMealError(entry, enT.t, enT.tMeal, "en")).toBe("Select food items for dinner on 2026-03-05, or remove the meal.");
    const hiT = tr(HI, "hi");
    const out = emptyMealError(entry, hiT.t, hiT.tMeal, "hi");
    expect(out).toContain((HI_ALL.mealType as Record<string, string>).DINNER);
    expect(out).not.toContain("dinner");
  });

  it("the order's Menu Approval tab reads the unsaved-edits message from the catalog", () => {
    const tab = readFileSync(join(__dirname, "../../../../../app/(app)/orders/[id]/_components/order-menu-approval-tab.tsx"), "utf8");
    expect(tab).not.toContain("UNSAVED_ORDER_EDITS_MESSAGE");
    expect(tab).toContain('"errors.unsavedOrderEdits"');
    expect((EN.menuApprovalReview as { errors: { unsavedOrderEdits: string } }).errors.unsavedOrderEdits).toBe(
      "You have unsaved changes on this order. Save them first so the customer sees them, then send the menu.",
    );
  });
});
