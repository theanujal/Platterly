import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createTranslator } from "use-intl";
import en from "../../../../../packages/messages/en.json";
import hi from "../../../../../packages/messages/hi.json";
import { PRESETS, describeRange } from "@/lib/time/date-range";
import { formatAmount, formatAmountExact, formatEventDates } from "@/modules/orders/order-card";
import { greetingKey } from "../_components/dashboard-header";

const t = (messages: object, locale: string) => createTranslator({ locale: locale as "en", messages: messages as never }) as unknown as (key: string, values?: Record<string, unknown>) => string;
const tEn = t(en, "en");

describe("dashboard text (L2)", () => {
  it("keeps the preset labels word for word under common.dateRange", () => {
    for (const p of PRESETS) expect(tEn(`common.dateRange.${p.key}`), p.key).toBe(p.label);
  });

  it("greets by the kitchen's hour: before 12, before 17, else evening", () => {
    expect([5, 11, 12, 16, 17, 23].map(greetingKey)).toEqual(["goodMorning", "goodMorning", "goodAfternoon", "goodAfternoon", "goodEvening", "goodEvening"]);
    expect(tEn("dashboard.header.title", { greeting: tEn("dashboard.header.goodAfternoon"), name: "Asha Rao" })).toBe("Good afternoon, Asha Rao");
  });

  it("builds the English sentences exactly as the cards did", () => {
    expect(tEn("dashboard.needsAttention.ordersAwaitingConfirmation", { count: 1 })).toBe("1 order awaiting confirmation");
    expect(tEn("dashboard.needsAttention.ordersAwaitingConfirmation", { count: 3 })).toBe("3 orders awaiting confirmation");
    expect(tEn("dashboard.needsAttention.paymentsOverdue", { count: 2 })).toBe("2 payments overdue");
    expect(tEn("dashboard.needsAttention.menuApprovalsPending", { count: 1 })).toBe("1 menu approval pending");
    expect(tEn("dashboard.kpi.orders", { count: 1 })).toBe("1 order");
    expect(tEn("dashboard.kpi.orders", { count: 0 })).toBe("0 orders");
    expect(tEn("dashboard.calendar.orders", { count: 2 })).toBe("2 orders");
    expect(tEn("dashboard.eventInsights.events", { count: 1 })).toBe("1 event");
    expect(tEn("dashboard.kpi.needAttention", { count: 2 })).toBe("2 need attention");
    expect(tEn("dashboard.todaysOrders.guests", { count: 1 })).toBe("1 guests");
  });

  it("builds the overdue line with and without an order number and 'more'", () => {
    const line = (hasOrder: string, more: number) => tEn("dashboard.needsAttention.overdueDetail", { amount: "₹5,000.00", customer: "Asha", hasOrder, order: "ORD-7", more });
    expect(line("yes", 2)).toBe("₹5,000.00 balance due · Asha (ORD-7) and 2 more");
    expect(line("no", 0)).toBe("₹5,000.00 balance due · Asha");
    expect(tEn("dashboard.needsAttention.overdueBalance", { amount: "₹5,000.00" })).toBe("₹5,000.00 balance due");
    // The same message in Hindi keeps every part (customer, order, how many more).
    const hiLine = t(hi, "hi")("dashboard.needsAttention.overdueDetail", { amount: "₹5,000.00", customer: "Asha", hasOrder: "yes", order: "ORD-7", more: 2 });
    expect(hiLine).toContain("Asha");
    expect(hiLine).toContain("ORD-7");
    expect(hiLine).toContain("2");
  });

  it("formats money, dates and ranges as before in English, and gives text in the other languages", () => {
    expect(formatAmount(125000)).toBe("₹1,25,000");
    expect(formatAmount(1215.5)).toBe("₹1,215.50");
    expect(formatAmountExact(64440)).toBe("₹64,440.00");
    expect(describeRange({ from: "2026-10-01", to: "2026-10-31" })).toBe("1 Oct – 31 Oct 2026");
    // Event dates as stored: UTC midnight of the day (W3).
    expect(formatEventDates(new Date(Date.UTC(2026, 11, 5)), new Date(Date.UTC(2026, 11, 6)))).toBe("5–6 Dec 2026");
    for (const locale of ["te", "kn", "ta", "ml", "hi"] as const) {
      for (const text of [describeRange({ from: "2026-10-01", to: "2026-10-31" }, locale), formatEventDates(new Date(Date.UTC(2026, 11, 5)), new Date(Date.UTC(2026, 11, 6)), locale)]) {
        expect(text, locale).toMatch(/\S/);
        expect(text, locale).not.toMatch(/undefined|NaN/);
      }
    }
  });

  it("leaves no display 'en-IN' in the dashboard code (only the greeting's hour arithmetic)", () => {
    const dir = join(__dirname, "..");
    const files = [dir, join(dir, "_components")].flatMap((d) => readdirSync(d).filter((f) => /\.tsx?$/.test(f)).map((f) => join(d, f)));
    const withEnIn = files.filter((f) => readFileSync(f, "utf8").includes('"en-IN"')).map((f) => f.split("/").pop());
    expect(withEnIn).toEqual(["dashboard-header.tsx"]);
  });
});
