import { afterEach, describe, expect, it, vi } from "vitest";

// The kitchen actions' messages, in the person's language. Sign-in and the kitchen/production modules are stubbed: only the text is under test.
const lang = vi.hoisted(() => ({ locale: "en" as "en" | "hi" }));
const stubs = vi.hoisted(() => ({ updateKitchenStage: vi.fn(), returnOrderItem: vi.fn(), sendOrderItems: vi.fn() }));

vi.mock("@/lib/auth/require-session", () => ({
  requireActiveOrganization: async () => ({ session: { user: { id: "u1" } }, organizationId: "org1" }),
  requirePermission: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/modules/locations/active-location", () => ({ assertOrderAtMyLocation: async () => undefined }));
vi.mock("@/modules/kitchen/stage", () => ({ updateKitchenStage: stubs.updateKitchenStage }));
vi.mock("@/modules/production/production", () => ({ returnOrderItem: stubs.returnOrderItem, sendOrderItems: stubs.sendOrderItems }));
// Hindi stand-ins for the keys under test (the real drafts come in Task 5); English is the real catalog.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const en = (await import("../../../../../packages/messages/en.json")).default as Record<string, Record<string, unknown>>;
  const k = en.kitchenDashboard as Record<string, Record<string, unknown>>;
  const hi = {
    ...en,
    kitchenDashboard: {
      ...k,
      errors: { ...k.errors, stageLocked: "इस मेन्यू का किचन चरण अब नहीं बदला जा सकता।", invalidStage: "किचन का चरण चुनें।", somethingWrong: "कुछ गलत हो गया।" },
      production: { ...k.production, returned: "{quantity} {unit} {name} स्टॉक में वापस गया।" },
    },
  };
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: lang.locale, messages: (lang.locale === "hi" ? hi : en) as never, namespace: namespace as never }) };
});

import { setKitchenProductionStatusAction } from "../actions";
import { returnOrderItemAction, sendOrderItemsAction } from "../production/actions";

afterEach(() => {
  lang.locale = "en";
  vi.clearAllMocks();
});

describe("kitchen action messages (L2 area 3, Task 4)", () => {
  it("a locked stage answers in the person's language, and in today's English", async () => {
    stubs.updateKitchenStage.mockResolvedValue({ ok: false, code: "stage_locked", error: "This menu selection's kitchen stage can no longer be changed." });
    expect(await setKitchenProductionStatusAction("ms1", "READY")).toEqual({ ok: false, error: "This menu selection's kitchen stage can no longer be changed." });
    lang.locale = "hi";
    expect(await setKitchenProductionStatusAction("ms1", "READY")).toEqual({ ok: false, error: "इस मेन्यू का किचन चरण अब नहीं बदला जा सकता।" });
  });

  it("an invalid stage and the generic failure are translated too", async () => {
    stubs.updateKitchenStage.mockResolvedValue({ ok: false, code: "invalid_stage", error: "Pick a kitchen stage." });
    expect(await setKitchenProductionStatusAction("ms1", "NOPE" as never)).toEqual({ ok: false, error: "Pick a kitchen stage." });
    lang.locale = "hi";
    expect(await setKitchenProductionStatusAction("ms1", "NOPE" as never)).toEqual({ ok: false, error: "किचन का चरण चुनें।" });
    stubs.updateKitchenStage.mockResolvedValue({ ok: false, code: "failed", error: "Something went wrong." });
    expect(await setKitchenProductionStatusAction("ms1", "READY")).toEqual({ ok: false, error: "कुछ गलत हो गया।" });
  });

  it("the returned-to-stock sentence keeps quantity, unit and name in place", async () => {
    stubs.returnOrderItem.mockResolvedValue({ quantity: 2.5, unit: "kg", name: "Rice" });
    expect(await returnOrderItemAction("o1", "inv1")).toEqual({ ok: true, message: "2.5 kg of Rice returned to stock." });
    stubs.returnOrderItem.mockResolvedValue({ quantity: 1000.125, unit: "kg", name: "Rice" });
    expect(await returnOrderItemAction("o1", "inv1")).toEqual({ ok: true, message: "1000.125 kg of Rice returned to stock." });
    lang.locale = "hi";
    stubs.returnOrderItem.mockResolvedValue({ quantity: 2.5, unit: "kg", name: "Rice" });
    expect(await returnOrderItemAction("o1", "inv1")).toEqual({ ok: true, message: "2.5 kg Rice स्टॉक में वापस गया।" });
  });

  it("an internal error shows the translated fallback and nothing of the original", async () => {
    const internal = Object.assign(new Error("Invalid `prisma.inventory.update()` invocation in /src/modules/production/production.ts:12:3"), { name: "PrismaClientKnownRequestError" });
    stubs.sendOrderItems.mockRejectedValue(internal);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendOrderItemsAction("o1")).toEqual({ ok: false, error: "Something went wrong." });
    lang.locale = "hi";
    const result = await sendOrderItemsAction("o1");
    expect(result).toEqual({ ok: false, error: "कुछ गलत हो गया।" });
  });
});
