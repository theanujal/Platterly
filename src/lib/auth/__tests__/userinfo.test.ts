import { describe, it, expect, afterEach, vi } from "vitest";
import { fetchPlatterlyUserInfo } from "@/lib/auth/auth";
import { platformIssuer } from "@/lib/platform/config";

// F13 (security review 2026-11-23): the access token goes only to a userinfo address on the issuer's own origin, and neither call can hang.
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });

describe("central sign-in userinfo (F13)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("never sends the token to a userinfo address on another origin", async () => {
    const fetchMock = vi.fn(async () => json({ userinfo_endpoint: "https://evil.test/userinfo" }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchPlatterlyUserInfo({ accessToken: "secret-token" })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads userinfo on the issuer's origin, with a time limit on both calls", async () => {
    const userinfo = `${new URL(platformIssuer()).origin}/api/auth/oauth2/userinfo`;
    const fetchMock = vi.fn(async (url: string) =>
      url === userinfo ? json({ sub: `sub-${crypto.randomUUID()}`, email: `f13-${crypto.randomUUID()}@example.test`, email_verified: true }) : json({ userinfo_endpoint: userinfo }),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await fetchPlatterlyUserInfo({ accessToken: "secret-token" })).toMatchObject({ emailVerified: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const call of fetchMock.mock.calls as unknown as [string, RequestInit][]) expect(call[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});
