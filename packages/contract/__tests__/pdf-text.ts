import { inflateSync } from "node:zlib";

/**
 * Every piece of text a jsPDF document draws, in drawing order, one line each: page, font, size, position (rounded to 0.1 pt) and the text.
 * Used by the India output locks (worldwide step 0): a snapshot of these lines changes when any wording, amount, currency, date or layout changes.
 * Reads compressed (FlateDecode) and plain content streams alike. Not a test file itself: tests import it.
 */
export function pdfTextLines(bytes: ArrayBuffer | Uint8Array): string[] {
  const raw = Buffer.from(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
  const pdf = raw.toString("latin1");
  const lines: string[] = [];
  let page = 0;
  // Content streams carry the drawing; jsPDF writes one per page, in page order. Other streams (fonts, images) hold no BT blocks.
  for (const match of pdf.matchAll(/<<([^]*?)>>\s*stream\r?\n/g)) {
    const start = (match.index ?? 0) + match[0].length;
    const end = pdf.indexOf("endstream", start);
    const body = raw.subarray(start, end);
    let content: string;
    try {
      content = (/FlateDecode/.test(match[1]) ? inflateSync(body) : body).toString("latin1");
    } catch {
      continue;
    }
    if (!/\bBT\b/.test(content)) continue;
    page += 1;
    let font = "";
    let x = 0;
    let y = 0;
    for (const line of content.split(/\r?\n/)) {
      const tf = line.match(/^\/(\S+) (\S+) Tf$/);
      if (tf) font = `${tf[1]} ${Number(tf[2])}`;
      if (line === "BT") [x, y] = [0, 0];
      const td = line.match(/^(-?[\d.]+) (-?[\d.]+) Td$/);
      if (td) [x, y] = [x + Number(td[1]), y + Number(td[2])];
      const tj = line.match(/^\((.*)\) Tj$/);
      if (tj) lines.push(`p${page} ${font} @${x.toFixed(1)},${y.toFixed(1)} ${tj[1].replace(/\\([()\\])/g, "$1")}`);
    }
  }
  return lines;
}
