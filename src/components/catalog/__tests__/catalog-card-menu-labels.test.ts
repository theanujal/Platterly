import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CatalogCardMenu, DEFAULT_CATALOG_MENU_LABELS } from "../catalog-card-menu";
import { ActiveBadge } from "../catalog-display";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh() {} }) }));

const ok = async () => ({ ok: true as const });
const menu = (variant: "plain" | "overlay", labels?: Parameters<typeof CatalogCardMenu>[0]["labels"]) =>
  renderToStaticMarkup(h(CatalogCardMenu, { name: "Paneer", entityLabel: "Food Item", variant, onEdit: () => {}, onDuplicate: ok, onDelete: ok, deleteDescription: "Gone for good.", labels }));

// L2 area 6, decision 3: Suppliers, Inventory and Menu Catalog pass no labels and keep today's English exactly.
describe("the shared row menu and Active badge without labels", () => {
  it("keeps today's English in the row icons and the overlay trigger", () => {
    const plain = menu("plain");
    for (const s of ['aria-label="Edit Paneer"', 'aria-label="Duplicate Paneer"', 'aria-label="Delete Paneer"']) expect(plain).toContain(s);
    expect(menu("overlay")).toContain('aria-label="Actions for Paneer"');
  });

  it("keeps today's English in every default label", () => {
    const L = DEFAULT_CATALOG_MENU_LABELS;
    expect([L.edit, L.duplicate, L.delete, L.activate, L.deactivate, L.cancel, L.deleting, L.duplicating, L.duplicated, L.ok, L.failed]).toEqual(["Edit", "Duplicate", "Delete", "Activate", "Deactivate", "Cancel", "Deleting…", "Duplicating…", "Duplicated", "OK", "That didn't work"]);
    expect([L.editName("X"), L.duplicateName("X"), L.deleteName("X"), L.actionsFor("X"), L.editEntity("Food Item")]).toEqual(["Edit X", "Duplicate X", "Delete X", "Actions for X", "Edit Food Item"]);
    expect([L.deleteTitle("X"), L.duplicateTitle("X"), L.duplicateBody("X"), L.createdBody("X")]).toEqual(['Delete "X"?', 'Duplicate "X"?', 'A copy called "X (Copy)" will be created.', 'Created "X". It is in the list now.']);
  });

  it("takes a caller's labels, falling back to English for the rest", () => {
    const html = menu("plain", { editName: (n) => `बदलें ${n}`, deleteName: (n) => `हटाएँ ${n}` });
    expect(html).toContain('aria-label="बदलें Paneer"');
    expect(html).toContain('aria-label="हटाएँ Paneer"');
    expect(html).toContain('aria-label="Duplicate Paneer"');
  });

  it("ActiveBadge says Active / Inactive, or the caller's words", () => {
    const text = (active: boolean, labels?: { active: string; inactive: string }) => renderToStaticMarkup(h(ActiveBadge, { active, labels })).replace(/<[^>]+>/g, "");
    expect([text(true), text(false)]).toEqual(["Active", "Inactive"]);
    expect(text(false, { active: "सक्रिय", inactive: "निष्क्रिय" })).toBe("निष्क्रिय");
  });
});
