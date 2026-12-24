import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// W5 guard: every screen converts and lists units with the kitchen's own units, never with India's by default.
/** Argument count that includes the kitchen's units (see src/modules/recipes/recipe-math.ts). */
const ARGS_WITH_UNITS: Record<string, number> = { enterableUnits: 2, toStockUnit: 4, friendlyQuantity: 3 };

function problems(file: string, text: string): string[] {
  const hits: string[] = [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === "UNIT_OPTIONS") hits.push(`${file}: UNIT_OPTIONS`);
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.arguments.length < (ARGS_WITH_UNITS[node.expression.text] ?? 0)) hits.push(`${file}: ${node.getText()}`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return hits;
}

const files = readdirSync("src", { recursive: true, encoding: "utf8" })
  .map((file) => `src/${file}`)
  .filter((file) => /\.tsx?$/.test(file) && !/__tests__\/|\.test\./.test(file) && file !== "src/modules/inventory/options.ts");

describe("units guard", () => {
  it("catches India's list and a call without the kitchen's units", () => {
    expect(problems("a.tsx", 'UNIT_OPTIONS; toStockUnit(f(1, 2), "oz", "lb"); enterableUnits("kg"); friendlyQuantity(1, "kg")')).toHaveLength(4);
    expect(problems("a.tsx", 'ALL_UNIT_OPTIONS; toStockUnit(1, "oz", "lb", k); enterableUnits("kg", k); friendlyQuantity(1, "kg", k)')).toEqual([]);
  });

  it("finds neither in the app's code", () => {
    expect(files.length).toBeGreaterThan(200);
    const hits = files.flatMap((file) => {
      const text = readFileSync(file, "utf8");
      return /\bUNIT_OPTIONS\b|enterableUnits|toStockUnit|friendlyQuantity/.test(text) ? problems(file, text) : [];
    });
    expect(hits).toEqual([]);
  });
});
