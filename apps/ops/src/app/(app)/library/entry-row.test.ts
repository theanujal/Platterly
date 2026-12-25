import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LibraryEntryDoc } from "@platterly/contract";

const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/session", () => ({ requireStaff: async () => ({ id: "s1" }) }));
vi.mock("@/modules/library/library", () => ({ LibraryReviewError: class extends Error {}, updateLibraryEntry: async (_key: string, update: Record<string, unknown>) => void sent.push(update) }));
import { entryAction } from "./actions";
import { EntryRow } from "./entry-row";

const entry: LibraryEntryDoc = { id: "e1", kind: "INGREDIENT", name: "Muesli", description: null, categoryName: "Other", foodType: null, unit: "kg", aliases: [], isActive: true };
const row = (extra: Partial<LibraryEntryDoc>) => renderToStaticMarkup(createElement(EntryRow, { productKey: "catering", e: { ...entry, ...extra } }));
const save = (extra: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries({ productKey: "catering", id: "e1", kind: "INGREDIENT", intent: "save", name: "Muesli", categoryName: "Other", unit: "kg", ...extra })) form.set(k, v);
  return entryAction({}, form);
};

// W6b: the reviewer reads and changes the suggested allergens.
describe("suggested allergens of a library ingredient", () => {
  beforeEach(() => void (sent.length = 0));

  it("shows them, says when there are none, and shows nothing for an older product", () => {
    expect(row({ allergens: { contains: ["OATS"], mayContain: ["PINE_NUT", "TREE_NUT"] } })).toContain("Contains Oats; May contain Pine nut, Tree nut (kind not known)");
    expect(row({ allergens: null })).toContain("No allergen suggestion");
    expect(row({})).not.toMatch(/allergen/i);
  });

  it("sends the picks, and nothing about allergens when the entry had none to show", async () => {
    await save({ "allergen-MILK": "", "allergen-OATS": "contains", "allergen-PINE_NUT": "mayContain" });
    expect(sent[0].allergens).toEqual({ contains: ["OATS"], mayContain: ["PINE_NUT"] });
    await save({});
    expect(sent[1]).not.toHaveProperty("allergens");
  });
});
