import { describe, it, expect, vi, beforeEach } from "vitest";

const state = vi.hoisted(() => ({ ip: "9.9.9.9", requested: [] as string[], verified: [] as string[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": state.ip }) }));
vi.mock("@/modules/mobile-api/sign-in-code", () => ({
  requestSignInCode: async (email: string) => void state.requested.push(email),
  verifySignInCode: async (email: string) => (state.verified.push(email), null),
}));
vi.mock("@/lib/auth/auth", () => ({ auth: {} }));

import { POST as requestCode } from "../auth/code/route";
import { POST as verifyCode } from "../auth/verify/route";

const post = (body: unknown) => new Request("http://x/api", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => {
  state.requested.length = state.verified.length = 0;
});

describe("app sign-in: one visitor address cannot hammer the public routes", () => {
  it("answers 429 to the 11th code request an hour from one address, and still serves another address", async () => {
    state.ip = "10.1.1.1";
    for (let i = 0; i < 10; i++) expect((await requestCode(post({ email: `a${i}@example.test` }), undefined)).status).toBe(200);
    const blocked = await requestCode(post({ email: "late@example.test" }), undefined);
    expect(blocked.status).toBe(429);
    expect((await blocked.json()).error.code).toBe("too_many_requests");
    expect(state.requested).toHaveLength(10);
    state.ip = "10.1.1.2";
    expect((await requestCode(post({ email: "other@example.test" }), undefined)).status).toBe(200);
  });

  it("answers 429 to the 31st code check an hour from one address, before looking at the code", async () => {
    state.ip = "10.2.2.2";
    for (let i = 0; i < 30; i++) expect((await verifyCode(post({ email: "a@example.test", code: "123456" }), undefined)).status).toBe(400);
    expect((await verifyCode(post({ email: "a@example.test", code: "123456" }), undefined)).status).toBe(429);
    expect(state.verified).toHaveLength(30);
  });
});
