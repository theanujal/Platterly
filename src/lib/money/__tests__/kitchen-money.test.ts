import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { getKitchenMoney } from "../kitchen-money";
import { docMoney, formatFor } from "../format";
import { MoneyProvider, useMoney } from "../use-money";

// W4 Task 2: the kitchen's money on the server (getKitchenMoney) and in client components (useMoney under the app layout's MoneyProvider).
const orgIds: string[] = [];
afterAll(async () => {
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
});

async function kitchen(countryCode: string, currency: string) {
  const id = crypto.randomUUID();
  orgIds.push(id);
  await prisma.organization.create({ data: { id, name: `Money ${countryCode}`, slug: `money-${id.slice(0, 8)}`, status: "ACTIVE", createdAt: new Date(), countryCode, currency } });
  return id;
}

describe("getKitchenMoney", () => {
  it("reads the kitchen's currency and its country's number locale", async () => {
    expect(await getKitchenMoney(await kitchen("US", "USD"))).toEqual({ currency: "USD", locale: "en-US" });
    expect(await getKitchenMoney(await kitchen("IN", "INR"))).toEqual({ currency: "INR", locale: "en-IN" });
  });
  it("is India for a missing kitchen, never throws", async () => {
    expect(await getKitchenMoney("no-such-kitchen")).toEqual({ currency: "INR", locale: "en-IN" });
  });
});

function Probe() {
  const m = useMoney();
  return h("p", null, [m.money(1234.5), m.money(1234.5, "upTo2"), m.number(125000), m.symbol, m.currency].join("|"));
}

describe("useMoney", () => {
  it("is India outside a provider (a test render, a page outside the app layout)", () => {
    expect(renderToStaticMarkup(h(Probe))).toBe("<p>₹1,234.50|₹1,234.5|1,25,000|₹|INR</p>");
  });
  it("follows the kitchen inside MoneyProvider", () => {
    expect(renderToStaticMarkup(h(MoneyProvider, { value: { currency: "GBP", locale: "en-GB" }, children: h(Probe) }))).toBe("<p>£1,234.50|£1,234.5|125,000|£|GBP</p>");
  });
});

describe("docMoney", () => {
  it("formats a saved document in its own currency; a missing or broken one reads INR", () => {
    expect(docMoney("USD")(1500)).toBe("$1,500.00");
    expect(docMoney("GBP")(-2, "upTo2")).toBe("-£2");
    expect(docMoney(null)(150000)).toBe("₹1,50,000.00");
    expect(docMoney("BTC")(1)).toBe("₹1.00");
  });
});

describe("formatFor", () => {
  it("gives the same formatters without React, for server code, PDFs and exports", () => {
    const usd = formatFor({ currency: "USD", locale: "en-US" });
    expect([usd.money(-12), usd.number(1500.25, { max: 1 }), usd.symbol]).toEqual(["-$12.00", "1,500.3", "$"]);
  });
});
