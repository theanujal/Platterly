import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { History } from "lucide-react";
import { describe, expect, it, vi } from "vitest";
import type { Locale } from "@platterly/messages";
import en from "../../../../../../../packages/messages/en.json";
import { areaMessages, clientMessages } from "@/i18n/client-messages";
import { getOrderStatusHint, getOrderStatusHintKey } from "@/modules/orders/order-status";
import { ORDERS_NAMESPACES } from "../../../orders-namespaces";
import { StatusPanel, type StatusHistoryEntry } from "../../../_components/status-panel";
import { DateTile } from "../../../_components/event-venues-editor";
import { OrderSummaryCard } from "../order-summary-card";
import { OrderStatusCard } from "../order-status-card";

// The copy button keeps its text in a click handler; this stand-in shows it so the test can read it.
vi.mock("@/components/ui/copy-button", async () => {
  const { createElement } = await import("react");
  return { CopyButton: ({ value }: { value: string }) => createElement("pre", null, value) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/orders/x", useSearchParams: () => new URLSearchParams() }));

type Messages = Record<string, Record<string, unknown>>;
const EN = en as unknown as Messages;
function withOverrides(overrides: Record<string, string>): Messages {
  const copy = structuredClone(EN);
  for (const [path, value] of Object.entries(overrides)) {
    const keys = path.split(".");
    let node: Record<string, unknown> = copy;
    for (const k of keys.slice(0, -1)) node = node[k] as Record<string, unknown>;
    node[keys.at(-1)!] = value;
  }
  return copy;
}
const render = (el: React.ReactElement, messages: Messages, locale: Locale = "en") => renderToStaticMarkup(h(NextIntlClientProvider, { locale, messages, timeZone: "Asia/Kolkata", children: el }));
const text = (html: string) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");

const history: StatusHistoryEntry[] = [
  { id: "a", subject: "ORDER", fromStatus: "APPROVED", toStatus: "SENT_TO_KITCHEN", source: "AUTOMATIC", trigger: "Payment received", reason: null, actorName: "Asha", createdAt: new Date("2026-11-22T03:45:00Z") },
  { id: "b", subject: "ORDER", fromStatus: "PENDING_REVIEW", toStatus: "APPROVED", source: "MANUAL", trigger: null, reason: "Customer confirmed", actorName: null, createdAt: new Date("2026-11-21T06:00:00Z") },
];
const panel = (over: Record<string, unknown> = {}) =>
  h(StatusPanel, {
    title: "Order Status",
    icon: History,
    currentLabel: "Approved",
    currentTone: "success",
    options: [{ value: "APPROVED", label: "Approved" }],
    currentValue: "APPROVED",
    canChange: true,
    onChange: async () => ({ ok: true }) as const,
    history,
    idPrefix: "t",
    ...over,
  });
// What the panel showed before L2 for a date (HEAD's formatWhen).
const headWhen = (d: Date) => d.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

describe("order page text (L2 area 2, Part B)", () => {
  it("the status panel's own text comes from statusHistory, so it needs no orders.* text (the approval review cards use it too)", () => {
    const plain = areaMessages(EN, ["statusHistory"]) as Messages;
    const full = text(render(panel(), plain));
    for (const s of ["Change status manually", "Status History", "Manual", "Automatic", "Payment received", "Customer confirmed", "Someone", headWhen(history[0].createdAt)]) expect(full, s).toContain(s);
    const compact = text(render(panel({ compact: true, historyName: "approval" }), plain));
    expect(compact).toContain(`Last updated ${headWhen(history[0].createdAt)}`);
    expect(compact).toContain("View approval history");
    expect(text(render(panel({ compact: true }), plain))).toContain("View status history");
    const edit = render(panel({ requireEdit: true }), plain);
    expect(edit).toContain('aria-label="Edit order status"');
  });

  it("the status card leads with the kitchen's stage and offers send and recall only at the right stages (#130, #135)", () => {
    const messages = areaMessages(EN, ORDERS_NAMESPACES) as Messages;
    const kitchen = [{ id: "k", subject: "KITCHEN", fromStatus: "PENDING", toStatus: "IN_PREPARATION", source: "AUTOMATIC", trigger: null, reason: null, actorName: "Chef Ravi", createdAt: new Date("2026-11-21T08:00:00Z") }] as StatusHistoryEntry[];
    const card = (status: string, menuStatus: string, stage = "PENDING", over: Record<string, unknown> = {}) =>
      text(render(h(OrderStatusCard, { orderId: "o", status, hint: "", history: kitchen, canApprove: true, menu: { menuSelectionId: "m", status: menuStatus, kitchenProductionStatus: stage }, ...over } as never), messages));
    const started = card("SENT_TO_KITCHEN", "FINAL_LOCKED", "IN_PREPARATION");
    expect(started).toContain("Kitchen Status: In Preparation");
    expect(started).toContain("Chef Ravi");
    expect(started).not.toContain("Recall to Edit");
    const pending = card("SENT_TO_KITCHEN", "FINAL_LOCKED");
    expect(pending).toContain("Recall to Edit");
    expect(pending).not.toContain("Chef Ravi"); // the stage was set some other way since
    expect(card("SENT_TO_KITCHEN", "FINAL_LOCKED", "PENDING", { canChange: false })).not.toContain("Recall to Edit");
    expect(card("APPROVED", "CUSTOMER_APPROVED")).toMatch(/Approve & Send to Kitchen[^]*Recall to Edit/);
    expect(card("APPROVED", "CUSTOMER_APPROVED", "PENDING", { canApprove: false })).not.toMatch(/Send to Kitchen|Recall to Edit/);
    expect(card("AWAITING_CUSTOMER_APPROVAL", "SENT_TO_CUSTOMER")).toContain("Recall to Edit");
    expect(card("PENDING_REVIEW", "DRAFT")).not.toContain("Recall to Edit");
  });

  it("the status panel in another language keeps stored trigger text and names as they were saved", () => {
    const hi = areaMessages(withOverrides({ "statusHistory.manual": "मैन्युअल", "statusHistory.someone": "कोई", "statusHistory.viewHistory": "{name, select, approval {स्वीकृति} other {स्थिति}} इतिहास देखें" }), ["statusHistory"]) as Messages;
    const out = text(render(panel(), hi, "hi"));
    expect(out).toContain("मैन्युअल");
    expect(out).toContain("कोई");
    expect(out).toContain("Payment received");
    expect(text(render(panel({ compact: true, historyName: "approval" }), hi, "hi"))).toContain("स्वीकृति इतिहास देखें");
  });

  it("the date tile shows the month in the person's language", () => {
    expect(text(render(h(DateTile, { date: "2026-03-05" }), clientMessages(EN) as Messages))).toContain("Mar");
    const ta = text(render(h(DateTile, { date: "2026-03-05" }), clientMessages(EN) as Messages, "ta"));
    expect(ta).not.toContain("Mar");
    expect(ta).toMatch(/\S/);
  });

  it("the order summary card and its copy text follow the language", () => {
    const props = { customer: "Asha Rao", orderType: "Multi Order", eventType: null, eventDate: "20–21 Dec 2026", venue: null, guests: { total: 127, adults: 120, below5: 3, from5to10: 4 }, orderNumber: "AT-0900", status: "APPROVED" as const, assignedKitchen: null, showKitchen: true, createdAt: new Date("2026-11-20T04:30:00Z"), updatedAt: new Date("2026-11-21T06:00:00Z") };
    const html = render(h(OrderSummaryCard, props), areaMessages(EN, ORDERS_NAMESPACES) as Messages);
    const out = text(html);
    for (const s of ["Order Summary", "Order No.", "Event Type", "Not set", "Not assigned", "Created on", "Last update"]) expect(out, s).toContain(s);
    // The copy button's text, word for word as before.
    expect(html.replace(/&amp;/g, "&").replace(/&lt;/g, "<")).toContain(`Guests: 127 (120 Adults, 3 Children <5, 4 Children 5–10)`);
    const hi = text(render(h(OrderSummaryCard, props), areaMessages(withOverrides({ "orders.summary.title": "ऑर्डर सारांश", "orders.summary.notSet": "तय नहीं" }), ORDERS_NAMESPACES) as Messages, "hi"));
    expect(hi).toContain("ऑर्डर सारांश");
    expect(hi).toContain("तय नहीं");
  });

  it("the status hint has a key whose English is the module's English, for every status and kitchen stage", () => {
    const tHint = (key: string) => key.split(".").reduce<unknown>((n, k) => (n as Record<string, unknown>)[k], EN.orders.statusHint) as string;
    for (const status of ["PENDING_REVIEW", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "SENT_TO_KITCHEN", "COMPLETED", "CANCELLED"] as const) expect(tHint(getOrderStatusHintKey(status)), status).toBe(getOrderStatusHint(status));
    for (const stage of ["PENDING", "IN_PREPARATION", "READY", "DELIVERED", "CANCELLED"] as const) expect(tHint(getOrderStatusHintKey("SENT_TO_KITCHEN", [stage])), stage).toBe(getOrderStatusHint("SENT_TO_KITCHEN", [stage]));
  });
});
