import { describe, it, expect, vi } from "vitest";

// next.config.ts turns on experimental.authInterrupts; Next passes it to the code as this flag (forbidden() refuses to run without it).
vi.stubEnv("__NEXT_EXPERIMENTAL_AUTH_INTERRUPTS", "true");
import { forbidden, notFound, redirect } from "next/navigation";
import { mobileRoute } from "../route";

// The real Next interrupts, so a Next upgrade that changes how they are thrown fails here first.
const call = (handler: () => Promise<Response>) => mobileRoute(handler)(new Request("http://catering.localhost/api/mobile/v1/x"), undefined);
const body = async (res: Response) => ({ status: res.status, ...(await res.json()) });

describe("mobileRoute: the web helpers' interrupts become JSON errors", () => {
  it("passes a normal answer through", async () => {
    const res = await call(async () => Response.json({ ok: true }));
    expect(await body(res)).toEqual({ status: 200, ok: true });
  });

  it("no session (redirect to the sign-in page) is 401 signed_out", async () => {
    expect(await body(await call(async () => redirect("/")))).toMatchObject({ status: 401, error: { code: "signed_out" } });
  });

  it("an ended plan (redirect to /plan-ended) is 403 organization_locked", async () => {
    expect(await body(await call(async () => redirect("/plan-ended")))).toMatchObject({ status: 403, error: { code: "organization_locked" } });
  });

  it("a suspended or closed business (redirect to /business-suspended) is 403 organization_suspended (#154)", async () => {
    expect(await body(await call(async () => redirect("/business-suspended")))).toMatchObject({ status: 403, error: { code: "organization_suspended" } });
  });

  it("no business yet (an invitation or the set-up page) is 403 no_organization", async () => {
    expect(await body(await call(async () => redirect("/invitations/abc/accept")))).toMatchObject({ status: 403, error: { code: "no_organization" } });
    expect(await body(await call(async () => redirect("/kitchenlogin/setting-up")))).toMatchObject({ status: 403, error: { code: "no_organization" } });
  });

  it("forbidden() is 403 forbidden and notFound() is 404 not_found", async () => {
    expect(await body(await call(async () => forbidden()))).toMatchObject({ status: 403, error: { code: "forbidden" } });
    expect(await body(await call(async () => notFound()))).toMatchObject({ status: 404, error: { code: "not_found" } });
  });

  it("any other redirect is 403 forbidden, never followed", async () => {
    expect(await body(await call(async () => redirect("/somewhere-else")))).toMatchObject({ status: 403, error: { code: "forbidden" } });
  });

  it("a real error still throws (Next logs it and answers 500)", async () => {
    await expect(call(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
  });
});
