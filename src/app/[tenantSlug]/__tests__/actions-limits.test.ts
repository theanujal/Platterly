import { beforeEach, describe, expect, it, vi } from "vitest";

// #160: every storefront step is rate-limited per visitor address, and a pick list longer than any real menu is refused
// before it reaches the database.
const limited = vi.fn<(bucket: string, limit?: number) => Promise<boolean>>(async () => false);
vi.mock("@/lib/public-rate-limit", () => ({ publicActionLimited: (bucket: string, limit?: number) => limited(bucket, limit) }));
vi.mock("@/modules/tenants/tenant", () => ({ getPublishedTenantBySlug: async () => ({ id: "org_1" }) }));
const draft = vi.hoisted(() => ({
  saveDraftDetails: vi.fn(async () => undefined),
  saveDraftMenuChoice: vi.fn(async () => undefined),
  saveDraftItems: vi.fn(async () => undefined),
  saveDraftAddOns: vi.fn(async () => undefined),
  getDraft: vi.fn(async () => ({ status: "IN_PROGRESS", data: { eventMealTypes: ["LUNCH"], meals: {} } })),
  buildDraftQuote: vi.fn(async () => ({ total: 1 })),
}));
vi.mock("@/modules/menu-approvals/storefront-draft", () => ({
  ...draft,
  startDraft: vi.fn(),
  submitDraft: vi.fn(),
  StorefrontDraftError: class StorefrontDraftError extends Error {},
}));

const { saveDetailsAction, saveMenuChoiceAction, saveItemsAction, saveAddOnsAction, saveBuildMenuAction, estimateQuoteAction } = await import("../actions");

const choice = { type: "MENU", menuId: "menu_1" } as never;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `id_${i}`);

beforeEach(() => {
  vi.clearAllMocks();
  limited.mockResolvedValue(false);
});

describe("storefront step limits (#160)", () => {
  it("refuses every save step once the visitor's hourly limit is used up, without saving", async () => {
    limited.mockResolvedValue(true);
    const results = [
      await saveDetailsAction("kitchen", "d1", new FormData()),
      await saveMenuChoiceAction("kitchen", "d1", "LUNCH", choice),
      await saveItemsAction("kitchen", "d1", "LUNCH", ids(1)),
      await saveAddOnsAction("kitchen", "d1", "LUNCH", ids(1)),
      await saveBuildMenuAction("kitchen", "d1", "LUNCH", { choice, itemIds: ids(1), addOnIds: [] }),
    ];
    for (const result of results) expect(result).toEqual({ ok: false, error: "Too many attempts. Please try again in a little while." });
    expect(limited.mock.calls.every(([bucket, limit]) => bucket === "draft-step" && limit === 300)).toBe(true);
    expect(draft.saveDraftDetails).not.toHaveBeenCalled();
    expect(draft.saveDraftMenuChoice).not.toHaveBeenCalled();
    expect(draft.saveDraftItems).not.toHaveBeenCalled();
    expect(draft.saveDraftAddOns).not.toHaveBeenCalled();
  });

  it("gives the running estimate its own, larger bucket, and runs nothing when it is used up", async () => {
    limited.mockResolvedValue(true);
    expect(await estimateQuoteAction("kitchen", "d1", "LUNCH", { choice, itemIds: ids(1), addOnIds: [] })).toEqual({ ok: false });
    expect(limited).toHaveBeenCalledWith("estimate", 600);
    expect(draft.getDraft).not.toHaveBeenCalled();
    expect(draft.buildDraftQuote).not.toHaveBeenCalled();
  });

  it("refuses more than 200 dishes or add-ons in one call, and allows 200", async () => {
    expect(await saveItemsAction("kitchen", "d1", "LUNCH", ids(201))).toMatchObject({ ok: false });
    expect(await saveAddOnsAction("kitchen", "d1", "LUNCH", ids(201))).toMatchObject({ ok: false });
    expect(await saveBuildMenuAction("kitchen", "d1", "LUNCH", { choice, itemIds: ids(1), addOnIds: ids(201) })).toMatchObject({ ok: false });
    expect(await estimateQuoteAction("kitchen", "d1", "LUNCH", { choice, itemIds: ids(201), addOnIds: [] })).toEqual({ ok: false });
    expect(draft.saveDraftItems).not.toHaveBeenCalled();
    expect(draft.saveDraftAddOns).not.toHaveBeenCalled();
    expect(draft.saveDraftMenuChoice).not.toHaveBeenCalled();
    expect(draft.buildDraftQuote).not.toHaveBeenCalled();

    expect(await saveItemsAction("kitchen", "d1", "LUNCH", ids(200))).toEqual({ ok: true });
    expect(await estimateQuoteAction("kitchen", "d1", "LUNCH", { choice, itemIds: ids(200), addOnIds: ids(200) })).toMatchObject({ ok: true });
  });
});
