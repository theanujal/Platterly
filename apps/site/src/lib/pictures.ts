import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The smaller copies scripts/pictures.mjs made of one Ops picture. */
export interface Picture {
  width: number;
  height: number;
  /** Smallest first. */
  copies: { file: string; width: number }[];
  share: { file: string; width: number; height: number };
}

let pictures: Record<string, Picture> | undefined;

/** The copies of an "/uploads/<name>" picture, or undefined when there are none (then the original is used). */
export function pictureFor(src: string): Picture | undefined {
  if (!pictures) {
    try {
      pictures = JSON.parse(readFileSync(join(process.cwd(), "src", "content", ".ops", "pictures.json"), "utf8")) as Record<string, Picture>;
    } catch {
      pictures = {};
    }
  }
  return pictures[src.replace(/^\/uploads\//, "")];
}
