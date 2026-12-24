import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const setSetting = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/require-session", () => ({ requireActiveOrganization: async () => ({ organizationId: "o1" }), requirePermission: async () => {} }));
vi.mock("@/lib/settings/settings", () => ({ getSetting: async () => null, setSetting: (...args: unknown[]) => setSetting(...args) }));

import { CurrencyPreferencesForm } from "../_components/currency-preferences-form";
import { updateCurrencyPreferencesAction } from "../actions";

describe("currency preferences (W4: the symbol comes from the kitchen's currency)", () => {
  it("has no symbol box", () => {
    const html = renderToStaticMarkup(createElement(CurrencyPreferencesForm, { initialValues: { decimalPlaces: 2, roundingMode: "none" } }));
    expect(html).not.toContain('id="symbol"');
    expect(html).toContain('id="decimalPlaces"');
  });
  it("saves rounding without a symbol", async () => {
    const data = new FormData();
    data.set("decimalPlaces", "2");
    data.set("roundingMode", "nearest_5");
    expect(await updateCurrencyPreferencesAction(data)).toEqual({ ok: true });
    expect(setSetting).toHaveBeenCalledWith("o1", "currency.preferences", { decimalPlaces: 2, roundingMode: "nearest_5" });
  });
});
