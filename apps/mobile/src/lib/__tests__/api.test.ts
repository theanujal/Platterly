import { ApiError, createApi } from "../api";

function setup(answer: { status: number; body: unknown }, savedLocation: string | null = null) {
  let token: string | null = "tok-1";
  const signedOut = jest.fn();
  const fetchMock = jest.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "content-type": "application/json" } }));
  const api = createApi({
    baseUrl: "http://catering.localhost:3000",
    fetch: fetchMock as unknown as typeof fetch,
    tokens: { get: async () => token, clear: async () => { token = null; } },
    location: { get: async () => savedLocation },
    onSignedOut: signedOut,
  });
  return { api, fetchMock, signedOut, token: () => token };
}

describe("API client", () => {
  it("calls Caterly's mobile API with the bearer token and returns the JSON", async () => {
    const { api, fetchMock } = setup({ status: 200, body: { role: "owner" } });
    await expect(api.get("/me")).resolves.toEqual({ role: "owner" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://catering.localhost:3000/api/mobile/v1/me");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer tok-1");
  });

  it("sends the owner's chosen location as x-caterly-location, and no such header when none is chosen", async () => {
    const chosen = setup({ status: 200, body: {} }, "loc-2");
    await chosen.api.get("/me");
    expect(new Headers(chosen.fetchMock.mock.calls[0]![1]?.headers).get("x-caterly-location")).toBe("loc-2");
    const none = setup({ status: 200, body: {} });
    await none.api.get("/me");
    expect(new Headers(none.fetchMock.mock.calls[0]![1]?.headers).has("x-caterly-location")).toBe(false);
  });

  it("on 401 forgets the token, tells the app it is signed out, and throws signed_out", async () => {
    const { api, signedOut, token } = setup({ status: 401, body: { error: { code: "signed_out", message: "Your session has ended." } } });
    await expect(api.get("/me")).rejects.toMatchObject({ status: 401, code: "signed_out" });
    expect(token()).toBeNull();
    expect(signedOut).toHaveBeenCalledTimes(1);
  });

  it("throws the server's error code and message for other refusals, and keeps the token", async () => {
    const { api, signedOut, token } = setup({ status: 403, body: { error: { code: "organization_locked", message: "This business's plan has ended." } } });
    const error = await api.get("/me").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "organization_locked", message: "This business's plan has ended." });
    expect(token()).toBe("tok-1");
    expect(signedOut).not.toHaveBeenCalled();
  });
});
