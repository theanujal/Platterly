// Smaller copies of the pictures that come from Platterly Ops, made during the site build (scripts/fetch-content.mjs).
import { writeFileSync } from "node:fs";
import { join, parse } from "node:path";
import sharp from "sharp";

/** 800 px covers a phone's width on a double-density screen, 1200 px a laptop's text column. */
const WIDTHS = [800, 1200];

/**
 * Writes WebP copies and one JPG for link previews next to the original, which keeps its own address. Returns what the pages need
 * (src/lib/pictures.ts), or null when the original must be used as it is: an animation, or a file sharp cannot read, which must not stop a publish.
 */
export async function makeCopies(bytes, name, dir) {
  try {
    const { pages = 1, format } = await sharp(bytes).metadata();
    if (format === "gif" || pages > 1) return null;
    const stem = parse(name).name;
    const { data, info } = await sharp(bytes).rotate().toBuffer({ resolveWithObject: true }); // rotate(): phone photos carry their turn as a note
    const widths = [...new Set(WIDTHS.map((w) => Math.min(w, info.width)))];
    const copies = [];
    for (const width of widths) {
      const file = `${stem}-${width}.webp`;
      writeFileSync(join(dir, file), await sharp(data).resize({ width }).webp({ quality: 75 }).toBuffer());
      copies.push({ file, width });
    }
    const share = await sharp(data).resize({ width: 1200, withoutEnlargement: true }).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer({ resolveWithObject: true });
    writeFileSync(join(dir, `${stem}-share.jpg`), share.data);
    return { width: info.width, height: info.height, copies, share: { file: `${stem}-share.jpg`, width: share.info.width, height: share.info.height } };
  } catch (error) {
    console.warn(`[content] ${name}: used as it is, no smaller copies (${error instanceof Error ? error.message : error}).`);
    return null;
  }
}
