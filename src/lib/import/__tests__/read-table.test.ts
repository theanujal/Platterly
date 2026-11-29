import { describe, it, expect } from "vitest";
import { strToU8, zipSync } from "fflate";
import { readTable, UnreadableFileError } from "../read-table";

// F4 (security review 2026-11-23): an .xlsx is a zip, and a tiny upload can unpack to gigabytes. The reader refuses one that unpacks past 20 MB.
const sheet = (rows: string) => `<worksheet><sheetData>${rows}</sheetData></worksheet>`;
const xlsx = (sheetXml: Uint8Array) => zipSync({ "xl/worksheets/sheet1.xml": sheetXml }, { level: 9 });

describe("readTable .xlsx size limit (F4)", () => {
  it("still reads a normal spreadsheet", () => {
    const file = xlsx(strToU8(sheet(`<row r="1"><c r="A1" t="inlineStr"><is><t>Paneer Tikka</t></is></c><c r="B1"><v>250</v></c></row>`)));
    expect(readTable(file, "menu.xlsx")).toEqual([["Paneer Tikka", "250"]]);
  });

  it("refuses a sheet that unpacks past 20 MB, though the upload is tiny", () => {
    const file = xlsx(new Uint8Array(25 * 1024 * 1024));
    expect(file.length).toBeLessThan(100_000);
    expect(() => readTable(file, "bomb.xlsx")).toThrow(UnreadableFileError);
    expect(() => readTable(file, "bomb.xlsx")).toThrow(/too large/);
  });

  it("an entry that under-states its size never unpacks past the size it states", () => {
    const file = xlsx(new Uint8Array(25 * 1024 * 1024));
    // Rewrite the unpacked size (4 bytes at offset 24 of the central directory entry, signature 0x02014b50) to 1 KB.
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    let cd = file.length - 22;
    while (view.getUint32(cd, true) !== 0x02014b50) cd--;
    view.setUint32(cd + 24, 1024, true);
    let rows: string[][] | undefined;
    try {
      rows = readTable(file, "liar.xlsx");
    } catch (error) {
      expect(error).toBeInstanceOf(UnreadableFileError);
    }
    if (rows) expect(rows.flat().join("").length).toBeLessThanOrEqual(1024);
  });
});
