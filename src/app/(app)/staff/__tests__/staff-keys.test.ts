import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { STAFF_DUTY_LABEL, STAFFING_STATUS_LABEL } from "@/modules/employees/duty";
import { DISPATCH_STATUS_LABEL, SETUP_STATUS_LABEL } from "@/modules/logistics/labels";
import { ORDERS_NAMESPACES } from "../../orders/orders-namespaces";
import { STAFF_NAMESPACES, STAFFING_NAMESPACES } from "../staff-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;
const LANGS = ["te", "kn", "ta", "ml", "hi"] as const;
const AREA = ["staff", "staffing", "staffingStatus", "dispatchStatus", "setupStatus"] as const;

const leaves = (o: unknown, p = ""): string[] =>
  o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => leaves(v, p ? `${p}.${k}` : k)) : [p];
const draft = (lang: string) => JSON.parse(readFileSync(join(__dirname, `../../../../../packages/messages/${lang}.json`), "utf8")) as Record<string, unknown>;

describe("staff + staffing text (L2 area 6)", () => {
  it("keeps the page titles", () => {
    expect(messages.staff?.meta).toEqual({ list: "Staff — Caterly", event: "Event Staffing — Caterly" });
  });

  it("has no key in a draft language that English lacks", () => {
    for (const ns of AREA) {
      expect(messages, ns).toHaveProperty(ns);
      const english = new Set(leaves(messages[ns]));
      for (const lang of LANGS) expect(leaves(draft(lang)[ns] ?? {}).filter((k) => !english.has(k)), `${lang} ${ns}`).toEqual([]);
    }
  });

  // Decision 1 (Sharath 2026-12-22): the Staffing and Logistics cards also sit on the order's Staffing tab.
  it("gives the staff pages their namespaces whole, and the order pages the staffing ones", () => {
    expect(STAFFING_NAMESPACES).toEqual(["staffing", "staffDuty", "dispatchStatus", "setupStatus"]);
    expect(STAFF_NAMESPACES).toEqual(["staff", "staffingStatus", "mealType", "staffing", "staffDuty", "dispatchStatus", "setupStatus"]);
    const picked = areaMessages(messages, STAFF_NAMESPACES);
    for (const ns of STAFF_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked).not.toHaveProperty("orders");
    for (const ns of STAFFING_NAMESPACES) expect(ORDERS_NAMESPACES, ns).toContain(ns);
    expect(areaMessages(messages, ORDERS_NAMESPACES)).not.toHaveProperty("staff");
  });

  it("matches the module labels exactly", () => {
    expect(messages.staffingStatus).toEqual(STAFFING_STATUS_LABEL);
    expect(messages.dispatchStatus).toEqual(DISPATCH_STATUS_LABEL);
    expect(messages.setupStatus).toEqual(SETUP_STATUS_LABEL);
    expect(messages.staffDuty).toEqual(STAFF_DUTY_LABEL);
  });

  // Turned on in Task 5: every date in the area goes through intlLocale(locale).
  it.skip("leaves no en-IN date call, 'en-GB' or 'en-US' in the area", () => {
    const staff = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = walk(staff)
      .flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line })))
      // The stat tiles' number call, toLocaleString("en-IN") with no options, stays (Latin digits).
      .filter(({ line }) => /toLocaleDateString\("en-IN"|toLocaleString\("en-IN",|"en-(GB|US)"/.test(line));
    expect(offenders.map(({ f, i }) => `${f.split("/(app)/")[1]}:${i + 1}`)).toEqual([]);
  });
});
