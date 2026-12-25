import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// W6 guard: tax goes on top of the price, and revenue leaves it out.
const SPLIT_HOME = ["src/modules/invoices/invoice-status.ts", "src/modules/invoices/invoice.ts"];

function problems(file: string, text: string): string[] {
  const hits: string[] = [];
  // Only orders from before W6 hold their GST inside the price, and only the invoice code knows which those are.
  if (!SPLIT_HOME.includes(file) && /\bsplitInclusiveGst\b/.test(text)) hits.push(`${file}: splitInclusiveGst`);
  // A report that reads orders from the database takes their amount through netTotal. The *-math files get it already without the tax.
  if (file.startsWith("src/modules/reports/") && /\bprisma\./.test(text)) {
    for (const [hit] of text.matchAll(/\.total\b|_sum:\s*\{[^}]*\btotal\b/g)) hits.push(`${file}: ${hit}`);
  }
  return hits;
}

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file}`)
  .filter((file) => /\.tsx?$/.test(file) && !/__tests__\/|\.test\./.test(file));

describe("tax guard", () => {
  it("catches GST split out of a price, and a report that counts the tax as revenue", () => {
    expect(problems("src/app/a.tsx", "splitInclusiveGst(105, 5, type)")).toHaveLength(1);
    expect(problems("src/modules/reports/a.ts", "prisma.order.findMany(); Number(o.total); prisma.order.aggregate({ _sum: { total: true } })")).toHaveLength(2);
    expect(problems("src/modules/reports/a.ts", "prisma.order.findMany({ select: { total: true, taxTotal: true } }); netTotal(o)")).toEqual([]);
    expect(problems("src/modules/reports/a-math.ts", "revenue += order.total")).toEqual([]);
  });

  it("finds neither in the app's code", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(files).toEqual(expect.arrayContaining([...SPLIT_HOME, "src/modules/reports/reports.ts", "src/modules/reports/more-reports.ts"]));
    expect(files.flatMap((file) => problems(file, readFileSync(file, "utf8")))).toEqual([]);
  });
});
