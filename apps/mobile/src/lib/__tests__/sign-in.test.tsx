import { act } from "react";

jest.mock("react-native", () => jest.requireActual("react-native-web"));
jest.mock("react-native-safe-area-context", () => ({ SafeAreaView: jest.requireActual("react-native-web").View }));
// use-intl is ES modules only, which jest here cannot load: the English words, looked up directly.
jest.mock("use-intl", () => ({
  useFormatter: () => ({}),
  useTranslations: (area: string) => (key: string) =>
    (jest.requireActual("../../../../../packages/messages/en.json").mobile as Record<string, Record<string, string>>)[area.replace("mobile.", "")]?.[key],
}));
jest.mock("expo-router", () => ({ Redirect: () => "signed in" }));
const mockStored: { token: string | null } = { token: "saved-token" };
jest.mock("../tokens", () => ({
  tokens: { get: async () => mockStored.token, set: async (v: string) => void (mockStored.token = v), clear: async () => void (mockStored.token = null) },
  savedLocation: { get: async () => null, set: async () => undefined, clear: async () => undefined },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// As in auth.test.tsx: the test brings its own document. It must exist before react-dom loads, or typing is not noticed, so the rest is required after it.
/* eslint-disable @typescript-eslint/no-require-imports */
const dom = new (require("jsdom").JSDOM)("", { url: "http://localhost" });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLIFrameElement: dom.window.HTMLIFrameElement, HTMLElement: dom.window.HTMLElement, ShadowRoot: dom.window.ShadowRoot });
const { createRoot } = require("react-dom/client");
const { default: Start } = require("../../../app/index") as typeof import("../../../app/index");
const { AuthProvider } = require("../auth") as typeof import("../auth");
/* eslint-enable @typescript-eslint/no-require-imports */

let offline = true;
let page: HTMLElement;
let root: { render(node: unknown): void; unmount(): void };
const button = (name: string) => [...page.querySelectorAll<HTMLElement>('[role="button"], button')].find((b) => b.textContent === name);
const press = (name: string) => act(async () => { if (!button(name)) throw new Error(`no button "${name}" in: ${page.textContent}`); button(name)!.click(); });
async function type(value: string) {
  const input = page.querySelector("input")!; // each step has one
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
async function open() {
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
  await act(async () => root.render(<AuthProvider><Start /></AuthProvider>));
}

beforeEach(() => {
  offline = true;
  globalThis.fetch = jest.fn(async (url: string) => {
    if (offline && url.endsWith("/me")) throw new TypeError("Network request failed");
    return { ok: true, status: 200, json: async () => (url.endsWith("/auth/verify") ? { token: "new-token" } : { user: { id: "cook" } }) };
  }) as unknown as typeof fetch;
});
afterEach(() => act(async () => root.unmount()));

it("a code accepted just before the network fails does not lock the screen: Retry signs in without a new code", async () => {
  mockStored.token = null;
  await open();
  await type("cook@example.test");
  await press("Send code");
  await type("123456");
  await press("Sign in");
  expect(button("Signing in…")).toBeUndefined();
  await press("Retry");
  expect(button("Retry")).toBeDefined(); // still offline: the button stays usable
  offline = false;
  await press("Retry");
  expect(page.textContent).toBe("signed in");
});

it("a signed-in person who opens the app offline gets back in with Retry", async () => {
  mockStored.token = "saved-token";
  await open();
  expect(page.textContent).toContain("Can't reach Caterly");
  offline = false;
  await press("Retry");
  expect(page.textContent).toBe("signed in");
});
