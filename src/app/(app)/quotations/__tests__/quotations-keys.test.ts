import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { CUSTOMERS_NAMESPACES } from "../../customers/customers-namespaces";
import { QUOTATIONS_NAMESPACES } from "../quotations-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;
const LANGS = ["te", "kn", "ta", "ml", "hi"] as const;

const leaves = (o: unknown, p = ""): string[] =>
  o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [p];

describe("quotations text (L2 area 7)", () => {
  it("keeps the page titles", () => {
    expect(messages.quotations.meta).toEqual({ list: "Quotations — Caterly", new: "New Quotation — Caterly", detail: "Quotation — Caterly" });
  });

  it("has no key in a draft language that English lacks", () => {
    const english = new Set(leaves(messages.quotations));
    for (const lang of LANGS) {
      const draft = JSON.parse(readFileSync(join(__dirname, `../../../../../packages/messages/${lang}.json`), "utf8")) as Record<string, unknown>;
      expect(leaves(draft.quotations ?? {}).filter((k) => !english.has(k)), lang).toEqual([]);
    }
  });

  // Decision 1 (Sharath 2026-12-15): the quotation form reads the order form's words, so the whole `orders` catalog rides along.
  it("gives the quotation pages their namespaces whole, and nothing from other areas", () => {
    // `allergens` for the guests' needs (W6b).
    expect(QUOTATIONS_NAMESPACES).toEqual(["quotations", "quotationStatus", "orders", "orderKind", "menuPlanner", "mealType", "allergens"]);
    const picked = areaMessages(messages, QUOTATIONS_NAMESPACES);
    for (const ns of QUOTATIONS_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("customers");
    expect(picked).not.toHaveProperty("dashboard");
    expect(areaMessages(messages, CUSTOMERS_NAMESPACES)).not.toHaveProperty("quotations");
  });

  it("has every quotations key drafted in each language", () => {
    const english = leaves(messages.quotations);
    for (const lang of LANGS) {
      const draft = JSON.parse(readFileSync(join(__dirname, `../../../../../packages/messages/${lang}.json`), "utf8")) as Record<string, unknown>;
      const have = new Set(leaves(draft.quotations ?? {}));
      expect(english.filter((k) => !have.has(k)), lang).toEqual([]);
    }
  });

  // Every date in the area goes through quotation-format.ts (English keeps today's en-IN calls there).
  it("leaves no 'en-IN', 'en-GB' or 'en-US' in the area except quotation-format.ts", () => {
    const root = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = walk(root)
      .filter((f) => !f.endsWith("quotation-format.ts"))
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      .filter(({ line }) => /"en-(IN|GB|US)"/.test(line));
    expect(offenders.map(({ f, i }) => `${f.split("/quotations/")[1]}:${i + 1}`)).toEqual([]);
  });
});
