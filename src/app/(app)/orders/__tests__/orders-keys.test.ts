import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import en from "../../../../../packages/messages/en.json";
import { areaMessages } from "@/i18n/client-messages";
import { ORDER_KIND_LABEL } from "../_components/order-display";
import { ORDERS_NAMESPACES } from "../orders-namespaces";

const messages = en as unknown as Record<string, Record<string, unknown>>;

// The option labels order-form.tsx showed before L2 (copied 2026-12-03), so the catalogs keep them word for word.
const VENUE_TYPE_EN = { CLUBHOUSE: "Clubhouse", HOTEL: "Hotel", BANQUET_HALL: "Banquet Hall", RESORT: "Resort", HOME: "Home", OFFICE: "Office", OTHER: "Other" };
const VEHICLE_ACCESS_EN = {
  VEHICLE_AND_PARKING: "Vehicle can enter venue & parking available",
  VEHICLE_NO_PARKING: "Vehicle can enter but no parking",
  NO_VEHICLE_ACCESS: "Vehicle cannot enter venue",
  MANUAL_LOADING_REQUIRED: "Manual loading required",
};

describe("orders text (L2 area 2)", () => {
  it("keeps the order kind, venue type and vehicle access labels word for word", () => {
    expect({ SINGLE: messages.orderKind.SINGLE, MULTI: messages.orderKind.MULTI }).toEqual(ORDER_KIND_LABEL);
    expect(messages.venueType).toEqual(VENUE_TYPE_EN);
    expect(messages.vehicleAccess).toEqual(VEHICLE_ACCESS_EN);
  });

  it("keeps the page titles", () => {
    expect(messages.orders.meta).toEqual({ list: "Orders — Caterly", detail: "Order — Caterly", new: "New Order — Caterly" });
  });

  it("gives an area its own namespaces on top of the shared client ones, and nothing else", () => {
    const picked = areaMessages(messages, ORDERS_NAMESPACES);
    for (const ns of ORDERS_NAMESPACES) expect(picked[ns], ns).toBe(messages[ns]);
    expect(picked.common).toBe(messages.common);
    expect(picked.orderStatus).toBe(messages.orderStatus);
    expect(picked).not.toHaveProperty("dashboard");
    expect(picked).not.toHaveProperty("mobile");
    expect(areaMessages(messages, ["dashboard"])).not.toHaveProperty("orders");
  });

  // order-form.tsx matches its read-only event rows by their translated label (React keys, the per-event filter, "needed"
  // marks): two fields with the same wording in one language would mix them up.
  it("keeps the form's field labels distinct from each other and from 'Not set' in every language", () => {
    const dir = join(__dirname, "../../../../../packages/messages");
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
      const form = (JSON.parse(readFileSync(join(dir, file), "utf8")).orders?.form ?? {}) as { fields?: Record<string, string>; notSet?: string };
      const labels = Object.values({ ...(messages.orders.form as { fields: Record<string, string> }).fields, ...form.fields });
      expect(labels.filter((l, i) => labels.indexOf(l) !== i), file).toEqual([]);
      expect(labels, file).not.toContain(form.notSet ?? (messages.orders.form as { notSet: string }).notSet);
    }
  });

  it("leaves no display 'en-IN' in the orders code", () => {
    const root = join(__dirname, "..");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? (f === "__tests__" ? [] : walk(join(d, f))) : /\.tsx?$/.test(f) ? [join(d, f)] : []));
    const offenders = walk(root).flatMap((f) => readFileSync(f, "utf8").split("\n").map((line, i) => ({ f, i, line }))).filter(({ line }) => line.includes('"en-IN"') && !line.includes("// time arithmetic"));
    expect(offenders.map(({ f, i }) => `${f.split("/orders/")[1]}:${i + 1}`)).toEqual([]);
  });
});
