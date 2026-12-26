import { QueryClientProvider } from "@tanstack/react-query";
import { act, type ComponentType } from "react";
import { queryClient } from "../query";

jest.mock("react-native", () => jest.requireActual("react-native-web"));
jest.mock("expo-router", () => ({ Redirect: () => null, Stack: { Screen: () => null }, router: {}, useLocalSearchParams: () => ({}) }));
// use-intl is ES modules only, which jest here cannot load: each text is its key and its values.
jest.mock("use-intl", () => ({ useTranslations: () => (key: string, values?: object) => `${key} ${JSON.stringify(values ?? {})}` }));
jest.mock("@/lib/format", () => ({ useFormatter: () => ({ dateTime: () => "", money: String }) }));
// The kitchen the person looks at, and Caterly's answer for it.
let mockLocation = "main";
const mockGet = jest.fn(async (path: string) =>
  path === "/overdue-payments"
    ? { can: {}, rows: [{ id: mockLocation, eventEndDate: "2026-11-20", customer: { name: `overdue at ${mockLocation}`, phone: "" } }] }
    : { suppliers: [{ id: "s", name: "Fresh Farms" }], items: [{ id: "i", name: `item at ${mockLocation}`, unit: "kg" }], supplierProducts: { s: ["i"] }, suggested: [] },
);
jest.mock("@/lib/auth", () => ({ useAuth: () => ({ state: { status: "signedIn", me: { location: { locationId: mockLocation } } }, api: { get: mockGet } }) }));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// As in sign-in.test.tsx: the test's document must exist before react-dom loads.
/* eslint-disable @typescript-eslint/no-require-imports */
const dom = new (require("jsdom").JSDOM)("", { url: "http://localhost" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLIFrameElement: dom.window.HTMLIFrameElement, HTMLElement: dom.window.HTMLElement, ShadowRoot: dom.window.ShadowRoot });
const { createRoot } = require("react-dom/client");
const { default: Overdue } = require("../../../app/overdue-payments") as typeof import("../../../app/overdue-payments");
const { default: PurchaseForm } = require("../../../app/purchasing/form") as typeof import("../../../app/purchasing/form");
/* eslint-enable @typescript-eslint/no-require-imports */

/** Opens the screen, reads it, and leaves it again. */
async function visit(Screen: ComponentType) {
  const page = document.createElement("div");
  const root = createRoot(page);
  await act(async () => root.render(<QueryClientProvider client={queryClient}><Screen /></QueryClientProvider>));
  await act(() => new Promise((r) => setTimeout(r, 20)));
  const text = page.textContent;
  await act(async () => root.unmount());
  await new Promise((r) => setTimeout(r, 20));
  return text;
}

afterEach(() => queryClient.clear()); // its 5-minute timers would keep jest open

it.each([["overdue payments", Overdue, "overdue at"], ["the purchase order form", PurchaseForm, "item at"]] as const)("%s: after a location switch shows only the new location", async (_name, Screen, words) => {
  mockLocation = "main";
  expect(await visit(Screen)).toContain(`${words} main`);
  mockLocation = "second";
  const text = await visit(Screen);
  expect(text).toContain(`${words} second`);
  expect(text).not.toContain(`${words} main`);
});

it("the purchase order form asks Caterly again each time it opens, so an edited draft never comes back with its old quantities", async () => {
  await visit(PurchaseForm);
  mockGet.mockClear();
  await visit(PurchaseForm);
  expect(mockGet).toHaveBeenCalled();
});
