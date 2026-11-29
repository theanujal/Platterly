import { beforeEach, describe, expect, it, vi } from "vitest";

const getStaff = vi.fn();
vi.mock("@/lib/session", () => ({ getStaff: () => getStaff() }));

import { POST } from "../route";

function upload(origin?: string): Request {
  const body = new FormData();
  // An SVG is refused by storeMedia before anything is written, so the allowed case never touches the database.
  body.set("file", new File(["<svg/>"], "x.svg", { type: "image/svg+xml" }));
  return new Request("http://ops.localhost:3200/api/site/media", { method: "POST", body, headers: origin ? { origin } : {} });
}

describe("POST /api/site/media origin check (security F6)", () => {
  beforeEach(() => {
    getStaff.mockReset();
    getStaff.mockResolvedValue({ id: "staff-1" });
  });

  it("refuses an upload sent from another site, even with a staff session", async () => {
    const response = await POST(upload("https://evil.test"));
    expect(response.status).toBe(403);
    expect(getStaff).not.toHaveBeenCalled();
  });

  it("refuses an upload with no origin header", async () => {
    expect((await POST(upload())).status).toBe(403);
  });

  it("lets an upload from Ops itself through to the picture checks", async () => {
    const response = await POST(upload("http://ops.localhost:3200"));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("PNG, JPG, GIF or WebP");
  });
});
