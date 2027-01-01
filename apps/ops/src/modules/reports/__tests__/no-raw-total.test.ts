import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * W10: reports and the dashboard read plan payments only through the loaders in `saas-report.ts`, which turn foreign
 * payments into rupees. A report reading payment amounts straight from the table would add dollars to rupees. Counts carry no money and are allowed.
 */
const dirs = [join(__dirname, ".."), join(__dirname, "../../dashboard")];
const READS = /subscriptionPayment\s*\.\s*(findMany|findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|aggregate|groupBy)\b|\$queryRaw/;

describe("reports read payments only through the rupee loaders", () => {
  it("no report or dashboard file but saas-report.ts reads plan payments", () => {
    const offenders: string[] = [];
    for (const dir of dirs)
      for (const name of readdirSync(dir)) {
        if (!name.endsWith(".ts") || name === "saas-report.ts") continue;
        if (READS.test(readFileSync(join(dir, name), "utf8"))) offenders.push(name);
      }
    expect(offenders).toStrictEqual([]);
  });
});
