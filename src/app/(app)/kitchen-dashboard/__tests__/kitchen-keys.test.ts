import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { KITCHEN_NAMESPACES } from "../kitchen-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;

describe("kitchen dashboard text (L2 area 3)", () => {
  it("keeps the page titles", () => {
    expect(messages.kitchenDashboard.meta).toEqual({
      board: "Kitchen Dashboard — Caterly",
      prep: "Preparation Sheet — Kitchen Dashboard — Caterly",
      production: "Production Planning — Caterly",
    });
  });

  it("has the stage control's text in its own namespace, carried by the kitchen pages and the order pages", () => {
    expect(messages.stageControl).toEqual({ markAs: "Mark as {stage}", changeStage: "Change stage", stageSelect: "Kitchen production stage" });
    expect(KITCHEN_NAMESPACES).toContain("stageControl");
    // StageActions also renders on /orders/[id] (approval-only view), under the orders provider.
    expect(ORDERS_NAMESPACES).toContain("stageControl");
  });

  it("gives the kitchen pages their namespaces and nothing from other areas", () => {
    const picked = areaMessages(messages, KITCHEN_NAMESPACES);
    for (const ns of KITCHEN_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("orders");
    expect(picked).not.toHaveProperty("dashboard");
    expect(areaMessages(messages, ORDERS_NAMESPACES)).not.toHaveProperty("kitchenDashboard");
  });

  it("leaves no display 'en-IN' in the kitchen dashboard code (the PDF route excepted)", () => {
    const root = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" || f === "pdf" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = walk(root).flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line }))).filter(({ line }) => line.includes('"en-IN"') && !line.includes("// time arithmetic"));
    expect(offenders.map(({ f, i }) => `${f.split("/kitchen-dashboard/")[1]}:${i + 1}`)).toEqual([]);
  });
});
