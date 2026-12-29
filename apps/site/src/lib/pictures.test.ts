import { mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeCopies } from "../../scripts/pictures.mjs";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "pictures-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));
const png = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: "#c60" } }).png().toBuffer();

describe("makeCopies", () => {
  it("makes an 800 and a 1200 px WebP and a share JPG, and keeps the shape", async () => {
    const made = await makeCopies(await png(1600, 900), "ab12-dish.png", dir);
    expect(made).toEqual({
      width: 1600,
      height: 900,
      copies: [{ file: "ab12-dish-800.webp", width: 800 }, { file: "ab12-dish-1200.webp", width: 1200 }],
      share: { file: "ab12-dish-share.jpg", width: 1200, height: 675 },
    });
    expect(readdirSync(dir).sort()).toEqual(["ab12-dish-1200.webp", "ab12-dish-800.webp", "ab12-dish-share.jpg"]);
    expect(await sharp(join(dir, "ab12-dish-800.webp")).metadata()).toMatchObject({ format: "webp", width: 800, height: 450 });
    expect(statSync(join(dir, "ab12-dish-share.jpg")).size).toBeGreaterThan(0);
  });

  it("never enlarges a small picture", async () => {
    const made = await makeCopies(await png(500, 400), "small.png", dir);
    expect(made?.copies).toEqual([{ file: "small-500.webp", width: 500 }]);
    expect(made?.share).toMatchObject({ width: 500, height: 400 });
  });

  it("turns a phone photo the right way up", async () => {
    const photo = await sharp(await png(400, 200)).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    expect(await makeCopies(photo, "phone.jpg", dir)).toMatchObject({ width: 200, height: 400 });
  });

  it("leaves a GIF, and a file it cannot read, as they are, so a publish never stops on a picture", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await makeCopies(await sharp(await png(50, 50)).gif().toBuffer(), "a.gif", dir)).toBeNull();
    expect(await makeCopies(Buffer.from("not a picture"), "b.png", dir)).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    expect(readdirSync(dir)).toEqual([]);
    warn.mockRestore();
  });
});
