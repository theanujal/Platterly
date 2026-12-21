import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { INVOICES_NAMESPACES, PAYMENTS_NAMESPACES } from "../invoices-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;
const LANGS = ["te", "kn", "ta", "ml", "hi"] as const;
const AREA = ["invoices", "payments"] as const;

const leaves = (o: unknown, p = ""): string[] =>
  o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [p];
const draft = (lang: string) => JSON.parse(readFileSync(join(__dirname, `../../../../../packages/messages/${lang}.json`), "utf8")) as Record<string, unknown>;

describe("invoices + payments text (L2 area 8)", () => {
  it("keeps the page titles", () => {
    expect(messages.invoices?.meta).toEqual({ list: "Invoices — Caterly", detail: "Invoice — Caterly", overdue: "Overdue Payments — Caterly" });
  });

  it("has no key in a draft language that English lacks", () => {
    for (const ns of AREA) {
      expect(messages, ns).toHaveProperty(ns);
      const english = new Set(leaves(messages[ns]));
      for (const lang of LANGS) expect(leaves(draft(lang)[ns] ?? {}).filter((k) => !english.has(k)), `${lang} ${ns}`).toEqual([]);
    }
  });

  // Decision 1 (Sharath 2026-12-22): the payments panel, its dialogs, Create Invoice and Download invoice also sit on the order pages.
  it("gives the invoice pages their namespaces whole, and the order pages the payment ones", () => {
    expect(PAYMENTS_NAMESPACES).toEqual(["payments", "paymentType", "paymentMethod"]);
    expect(INVOICES_NAMESPACES).toEqual(["invoices", "payments", "paymentType", "paymentMethod"]);
    const picked = areaMessages(messages, INVOICES_NAMESPACES);
    for (const ns of INVOICES_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("orders");
    expect(picked).not.toHaveProperty("quotations");
    for (const ns of PAYMENTS_NAMESPACES) expect(ORDERS_NAMESPACES, ns).toContain(ns);
    expect(areaMessages(messages, ORDERS_NAMESPACES)).not.toHaveProperty("invoices");
  });

  // Turned on in Task 7: every date in the area goes through longDate(d, locale).
  it("leaves no en-IN date call, 'en-GB' or 'en-US' in the area", () => {
    const app = join(__dirname, "../..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const files = [...walk(join(app, "invoices")), ...walk(join(app, "overdue-payments")), join(app, "orders/_components/draft-payments-panel.tsx")];
    const offenders = files
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      .filter(({ line }) => /toLocaleDateString\("en-IN"|"en-(GB|US)"/.test(line));
    expect(offenders.map(({ f, i }) => `${f.split("/(app)/")[1]}:${i + 1}`)).toEqual([]);
  });
});
