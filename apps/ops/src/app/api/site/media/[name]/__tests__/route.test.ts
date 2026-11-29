import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestTarget, signedHeaders } from "@platterly/contract";

vi.mock("@/lib/session", () => ({ getStaff: async () => null }));
vi.mock("@/modules/site-content/media", () => ({ readMedia: async (name: string) => (name === "a.png" ? { bytes: Buffer.from("png"), mime: "image/png" } : null) }));

import { GET } from "../route";

const SECRET = "site-secret-for-media-route-test";
const get = (name: string, headers: Record<string, string>) => GET(new Request(`http://ops.test/api/site/media/${name}`, { headers }), { params: Promise.resolve({ name }) });
const forName = (name: string) => signedHeaders(SECRET, "build-1", "", { target: requestTarget("GET", `https://ops.example/api/site/media/${name}`) });

describe("GET /api/site/media/[name] for the site build (security F12)", () => {
  beforeEach(() => { process.env.SITE_SECRET = SECRET; });
  afterEach(() => { delete process.env.SITE_SECRET; });

  it("answers a request signed for this picture", async () => {
    const response = await get("a.png", forName("a.png"));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("png");
  });

  it("refuses a signature made for another picture, a v1 signature and no signature", async () => {
    expect((await get("a.png", forName("b.png"))).status).toBe(401);
    expect((await get("a.png", signedHeaders(SECRET, "build-1", ""))).status).toBe(401);
    expect((await get("a.png", {})).status).toBe(401);
  });
});
