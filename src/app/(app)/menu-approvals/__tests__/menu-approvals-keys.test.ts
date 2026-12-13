import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { MENU_APPROVALS_NAMESPACES } from "../menu-approvals-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;

describe("menu approvals text (L2 area 4)", () => {
  it("keeps the page titles", () => {
    expect(messages.menuApprovals.meta).toEqual({ list: "Menu Approvals — Caterly", detail: "Menu Approval — Caterly" });
  });

  it("carries the review's text on the order pages too (the Menu Approval tab and the approve-only view render it)", () => {
    expect(messages.menuApprovalReview).toBeTypeOf("object");
    expect(ORDERS_NAMESPACES).toContain("menuApprovalReview");
    expect(areaMessages(messages, ORDERS_NAMESPACES)).toHaveProperty("menuApprovalReview");
  });

  it("sends the queue only what its client components read (Task 7 trim): the filter's catalog, plus the shared status names", () => {
    expect(MENU_APPROVALS_NAMESPACES).toEqual(["menuApprovals"]);
    const picked = areaMessages(messages, MENU_APPROVALS_NAMESPACES);
    expect(picked).toHaveProperty("menuApprovalStatus");
    expect(picked).not.toHaveProperty("menuApprovalReview");
    expect(picked).not.toHaveProperty("menuPlanner");
  });

  it("gives the queue its namespaces and nothing from other areas", () => {
    const picked = areaMessages(messages, MENU_APPROVALS_NAMESPACES);
    for (const ns of MENU_APPROVALS_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("orders");
    expect(picked).not.toHaveProperty("dashboard");
    expect(areaMessages(messages, ORDERS_NAMESPACES)).not.toHaveProperty("menuApprovals");
  });

  // Every date in the area goes through intlLocale. Money keeps "en-IN" on purpose (NUMBER_LOCALE).
  it("leaves no display 'en-IN' in the area except formatCurrency", () => {
    const roots = [join(__dirname, ".."), join(__dirname, "../../../../modules/menu-approvals/_components/review")];
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = roots
      .flatMap(walk)
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      .filter(({ line }) => line.includes('"en-IN"') && !line.includes("NUMBER_LOCALE") && !line.includes("// money"));
    expect(offenders.map(({ f, i }) => `${f.split("/src/")[1]}:${i + 1}`)).toEqual([]);
  });
});
