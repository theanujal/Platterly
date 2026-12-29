import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COUNTRIES_BY_CODE, COUNTRY_CODES } from "@platterly/contract/country";

// W6b guard: Platterly never says a dish is free from anything, safe or compliant; customers only ever read a confirmed list; every country has its list.
const LANGUAGES = ["en", "hi", "kn", "ml", "ta", "te"];
/** Anywhere in a message file. */
const NEVER = /free from|free-from|allergen[- ]free|safe for/i;
/** In the allergen texts, also the words on their own. */
const NEVER_IN_ALLERGENS = /\bsafe\b|\bcompliant\b/i;
/** These read a dish's current list whether or not the kitchen confirmed it; a customer's page must go through customerAllergens(). */
const KITCHEN_ONLY = /\b(dishAllergens|addOnAllergens)\b/;

function messageProblems(language: string, json: string): string[] {
  const hits: string[] = [];
  const walk = (value: unknown, path: string, inAllergens: boolean) => {
    if (typeof value === "string") {
      if (NEVER.test(value) || (inAllergens && NEVER_IN_ALLERGENS.test(value))) hits.push(`${language}: ${path}`);
    } else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) walk(child, path ? `${path}.${key}` : key, inAllergens || (path === "" && key === "allergens"));
    }
  };
  walk(JSON.parse(json), "", false);
  return hits;
}

const listFiles = (dir: string) =>
  readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((file) => `${dir}/${file}`)
    .filter((file) => /\.tsx?$/.test(file) && !/__tests__\/|\.test\./.test(file));

const CUSTOMER_FILES = [
  ...listFiles("src/app/[tenantSlug]"),
  ...listFiles("src/app/menu-approval"),
  ...listFiles("src/app/quote"),
  "src/modules/menu-approvals/approval-link.ts",
  "src/modules/menu-approvals/approval-view.ts",
  "src/modules/quotations/quotation-snapshot.ts",
  "src/modules/menus/menu.ts",
];

describe("allergen guard", () => {
  it("catches the words and a kitchen-only read", () => {
    expect(messageProblems("en", JSON.stringify({ a: { b: "Gluten free from today" }, allergens: { c: "Safe to eat" } }))).toEqual(["en: a.b", "en: allergens.c"]);
    expect(messageProblems("en", JSON.stringify({ a: "Keep your password safe", allergens: { c: "Not confirmed yet" } }))).toEqual([]);
    expect(KITCHEN_ONLY.test("const m = await dishAllergens(org, ids)")).toBe(true);
    expect(KITCHEN_ONLY.test("const shown = await customerAllergens(org, lines)")).toBe(false);
  });

  it("finds none of the words in the six message files", () => {
    const hits = LANGUAGES.flatMap((language) => messageProblems(language, readFileSync(`packages/messages/${language}.json`, "utf8")));
    expect(hits).toEqual([]);
  });

  it("lets customer pages read only the confirmed list", () => {
    expect(CUSTOMER_FILES.length).toBeGreaterThan(20);
    expect(CUSTOMER_FILES.filter((file) => KITCHEN_ONLY.test(readFileSync(file, "utf8")))).toEqual([]);
  });

  it("gives every country an allergen list", () => {
    expect(COUNTRY_CODES.filter((code) => COUNTRIES_BY_CODE[code].allergens.length === 0)).toEqual([]);
  });
});
