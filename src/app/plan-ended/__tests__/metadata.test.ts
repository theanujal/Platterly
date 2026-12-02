import { describe, expect, it, vi } from "vitest";

// The request's translations, in English: the tab title must not change for live kitchens.
vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const messages = (await import("../../../../packages/messages/en.json")).default;
  return { getTranslations: async (namespace?: string) => createTranslator({ locale: "en", messages, namespace: namespace as never }) };
});

import { generateMetadata } from "../page";

describe("plan-ended metadata", () => {
  it("keeps the English tab title, built per request rather than at import", async () => {
    expect(await generateMetadata()).toEqual({ title: "Plan ended — Caterly", robots: { index: false, follow: false } });
  });
});
