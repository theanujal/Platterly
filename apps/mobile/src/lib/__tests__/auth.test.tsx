import { act } from "react";
import { AuthProvider, useAuth } from "../auth";
import { queryClient } from "../query";

// The app does not install react-dom's types, so a plain import fails the typecheck in CI.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { createRoot } = require("react-dom/client");

const mockStored: { token: string | null } = { token: "owner-token" };
jest.mock("../tokens", () => ({
  tokens: { get: async () => mockStored.token, set: async (v: string) => void (mockStored.token = v), clear: async () => void (mockStored.token = null) },
  savedLocation: { get: async () => null, set: async () => undefined, clear: async () => undefined },
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The app's jest setup refuses the jsdom environment, so the test brings its own document (jsdom comes with jest-expo).
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dom = new (require("jsdom").JSDOM)();
Object.assign(globalThis, { document: dom.window.document, HTMLIFrameElement: dom.window.HTMLIFrameElement });

let auth: ReturnType<typeof useAuth>;
function Probe() {
  // eslint-disable-next-line react-hooks/globals
  auth = useAuth();
  return null;
}

afterEach(() => queryClient.clear()); // its 5-minute timers would keep jest open

it("a new sign-in after a network failure starts without the last person's data", async () => {
  let offline = false;
  globalThis.fetch = jest.fn(async (url: string) => {
    if (offline) throw new TypeError("Network request failed");
    const body = url.endsWith("/auth/verify") ? { token: "cook-token" } : { user: { id: mockStored.token } };
    return { ok: true, status: 200, json: async () => body };
  }) as unknown as typeof fetch;

  const root = createRoot(document.createElement("div"));
  await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>));
  expect(auth.state.status).toBe("signedIn");
  queryClient.setQueryData(["notifications"], "the owner's alerts");

  offline = true;
  await act(() => auth.switchLocation(null));
  expect(auth.state).toEqual({ status: "signedOut", reason: "offline" });

  offline = false;
  await act(() => auth.verifyCode("cook@example.test", "123456"));
  expect(auth.state).toMatchObject({ status: "signedIn", me: { user: { id: "cook-token" } } });
  expect(queryClient.getQueryData(["notifications"])).toBeUndefined();
  await act(async () => root.unmount());
});
