// W9 Task 3: Ops prices every purchase in the business's currency. India's quote, Razorpay requests and catalogue stay byte-identical.
// Plan: sharat-docs/plans/2027-01-02-worldwide-w9-w10-plans-per-currency.md, Task 3.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newId, signedHeaders, type Buyer } from "@platterly/contract";
import { prisma } from "@/lib/db";
import { registerProduct } from "@/modules/registry/products";
import { createPlan } from "@/modules/plans/plans";
import { buildPlanCatalogue, plansWithPricesAbroad } from "@/modules/platform-list/platform-plans";
import { confirmPayment, getBillingView, quoteCheckout, refetchInrTotal, saleCurrencyFor, scheduleDowngrade, startAutoPayCheckout, startCheckout } from "../billing";
import { startMakePrimary } from "../methods";
import { renderCreditNote, renderPaymentInvoice } from "../invoice-pdf";
import { approveRefund, requestRefund } from "../refunds";
import { ProfileError, saveProfile, type ProfileInput } from "../profile";
import type { InvoiceSnapshot } from "../math";
import { pdfTextLines } from "../../../../../../packages/contract/__tests__/pdf-text";

const KEY = "w9currency";
const NOT_ON_SALE = "Plans are not on sale in your country yet. Please contact Platterly.";
const RUPEE_COUPON = "This coupon works only for payments in rupees.";
const manifest = { contract: 1, productKey: KEY, name: "W9 Currency", version: "1", baseUrl: "https://x.example", entitlements: [], trial: { days: 7, entitlements: {} } };
const buyer: Buyer = { name: "Spice Route Caterers", addressLine1: "1 Main Rd", addressLine2: null, city: "Bengaluru", state: "Karnataka", postalCode: "560001", country: "India", gstin: null };

let server: Server;
let baseUrl = "";
let inboundSecret = "";
const savedEnv: Record<string, string | undefined> = {};
let profileBefore: Awaited<ReturnType<typeof prisma.platformBillingProfile.findUnique>>;
let calls: { path: string; body: Record<string, unknown> | null; raw: string | null }[] = [];
let counter = 0;
// What Razorpay says about a payment when Ops fetches it (W10): extra fields, or "down" for a Razorpay that does not answer.
let rzpPayment: Record<string, unknown> | "down" = {};
const realFetch = globalThis.fetch;
function fakeRazorpay(): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith("https://api.razorpay.com/")) return realFetch(input, init);
    const path = url.slice("https://api.razorpay.com/v1".length);
    const raw = init?.body ? String(init.body) : null;
    calls.push({ path, body: raw ? JSON.parse(raw) : null, raw });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (path === "/plans") return json({ id: `plan_W${++counter}` });
    if (path === "/customers") return json({ id: `cust_W${++counter}` });
    if (path === "/orders") return json({ id: `order_W${++counter}` });
    if (path === "/subscriptions") return json({ id: `sub_W${++counter}`, status: "created", current_start: null, current_end: null });
    if (/^\/payments\/[^/]+$/.test(path)) return rzpPayment === "down" ? new Response("bad gateway", { status: 502 }) : json({ id: path.slice(10), status: "captured", amount: 0, method: "card", ...rzpPayment });
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

const businessId = () => `biz_${Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32)}`;
async function business(countryCode: string) {
  const id = businessId();
  await prisma.business.create({ data: { id, name: `W9Currency ${countryCode}`, ownerEmail: "o@example.test", ownerPhone: "9845671203", ownerName: "O", countryCode, products: { create: { productKey: KEY } } } });
  return id;
}

async function clean() {
  await prisma.messageLog.deleteMany({ where: { productKey: KEY } });
  await prisma.notification.deleteMany({ where: { productKey: KEY } });
  await prisma.refund.deleteMany({ where: { payment: { productKey: KEY } } });
  await prisma.refundRequest.deleteMany({ where: { payment: { productKey: KEY } } });
  await prisma.subscriptionPayment.deleteMany({ where: { productKey: KEY } });
  await prisma.subscription.deleteMany({ where: { productKey: KEY } });
  await prisma.razorpayPlan.deleteMany({ where: { plan: { productKey: KEY } } });
  await prisma.productBillingProfile.deleteMany({ where: { productKey: KEY } });
  await prisma.business.deleteMany({ where: { name: { startsWith: "W9Currency" } } });
  await prisma.coupon.deleteMany({ where: { code: { in: ["W9TEN", "W9FIXED"] } } });
  await prisma.plan.deleteMany({ where: { productKey: KEY } });
  await prisma.product.deleteMany({ where: { key: KEY } });
}

/** Basic: ₹999 / ₹9,990 at 18%, USD 29 / 290, GBP 24 / no yearly. Max: ₹4,999 / ₹49,990, USD 49 / 490, GBP 39 / 390. Local: ₹500, not sold abroad. */
async function setup() {
  const basic = await createPlan({ productKey: KEY, code: "basic", name: "Basic", isTrial: false, priceMonthly: 999, priceAnnual: 9990, gstPercent: 18, highlights: [], entitlements: {} }, null);
  const max = await createPlan({ productKey: KEY, code: "max", name: "Max", isTrial: false, priceMonthly: 4999, priceAnnual: 49990, gstPercent: 18, highlights: [], entitlements: {} }, null);
  const local = await createPlan({ productKey: KEY, code: "local", name: "Local", isTrial: false, priceMonthly: 500, priceAnnual: 5000, gstPercent: 18, highlights: [], entitlements: {} }, null);
  await prisma.planPrice.createMany({
    data: [
      { planId: basic.id, currency: "USD", priceMonthly: 29, priceAnnual: 290 },
      { planId: basic.id, currency: "GBP", priceMonthly: 24, priceAnnual: null },
      { planId: max.id, currency: "USD", priceMonthly: 49, priceAnnual: 490 },
      { planId: max.id, currency: "GBP", priceMonthly: 39, priceAnnual: 390 },
    ],
  });
  return { basic, max, local };
}

beforeAll(async () => {
  for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) savedEnv[k] = process.env[k];
  profileBefore = await prisma.platformBillingProfile.findUnique({ where: { id: "platform" } });
  server = createServer((req, res) => {
    req.resume();
    req.on("end", () => {
      const reply = JSON.stringify({ ok: true });
      res.writeHead(200, signedHeaders(inboundSecret, newId("command"), reply));
      res.end(reply);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await clean();
  if (profileBefore) await prisma.platformBillingProfile.update({ where: { id: "platform" }, data: { ...profileBefore, updatedAt: undefined } });
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.unstubAllGlobals();
  await new Promise<void>((r) => server.close(() => r()));
});
beforeEach(async () => {
  await clean();
  calls = [];
  rzpPayment = {};
  process.env.RAZORPAY_KEY_ID = "rzp_test_key";
  process.env.RAZORPAY_KEY_SECRET = "razorpay_key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "razorpay_webhook_secret";
  vi.stubGlobal("fetch", fakeRazorpay());
  const { secrets } = await registerProduct({ key: KEY, name: "W9 Currency", baseUrl, actorUserId: null });
  inboundSecret = secrets.inbound;
  await prisma.product.update({ where: { key: KEY }, data: { manifest } });
  await prisma.platformBillingProfile.upsert({ where: { id: "platform" }, create: { id: "platform", legalName: "Platterly Pvt Ltd", state: "Karnataka", stateCode: "29", gstin: "29AAAAA0000A1Z5", invoicePrefix: "FP" }, update: { legalName: "Platterly Pvt Ltd", state: "Karnataka", stateCode: "29", gstin: "29AAAAA0000A1Z5", invoicePrefix: "FP", exportNote: null, lutNumber: null } });
});
afterEach(clean);

const q = (businessId: string, planId: string, interval: "MONTHLY" | "ANNUAL", couponCode?: string) => quoteCheckout({ businessId, productKey: KEY, planId, interval, couponCode });

describe("India stays exactly as it was", () => {
  it("quotes today's numbers, in rupees", async () => {
    const { basic } = await setup();
    const inBiz = await business("IN");
    expect(await q(inBiz, basic.id, "MONTHLY")).toStrictEqual({ planName: "Basic", interval: "MONTHLY", planPrice: 999, credit: 0, creditDays: 0, creditLabel: null, couponCode: null, discount: 0, renewalTotal: null, renewalFrom: null, amount: 999, gstPercent: 18, gstAmount: 179.82, total: 1178.82, currency: "INR" });
  });

  it("sends Razorpay the same order body, byte for byte", async () => {
    const { basic } = await setup();
    const inBiz = await business("IN");
    await startCheckout({ businessId: inBiz, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const order = calls.find((c) => c.path === "/orders")!;
    expect(order.raw).toBe(JSON.stringify({ amount: 1178820, currency: "INR", receipt: `sub-${inBiz.slice(4, 24)}`, notes: { businessId: inBiz, productKey: KEY, planId: basic.id, interval: "ANNUAL" } }));
  });

  it("writes the rupee value on a paid Indian payment", async () => {
    const { basic } = await setup();
    const inBiz = await business("IN");
    await startCheckout({ businessId: inBiz, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: inBiz } });
    await confirmPayment(pending.razorpayOrderId!, "pay_W_in");
    const paid = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: pending.id } });
    expect([paid.currency, Number(paid.total), Number(paid.inrTotal)]).toStrictEqual(["INR", 11788.2, 11788.2]);
  });

  it("keeps India's catalogue fields and adds the prices abroad", async () => {
    const { basic, local } = await setup();
    const catalogue = await buildPlanCatalogue();
    const plans = catalogue.products.find((p) => p.productKey === KEY)!.plans;
    const b = plans.find((p) => p.id === basic.id)!;
    expect(b.monthly).toStrictEqual({ amount: 999, gstPercent: 18, gstAmount: 179.82, total: 1178.82 });
    expect(b.prices).toStrictEqual([
      { currency: "USD", monthly: { amount: 29, gstPercent: 0, gstAmount: 0, total: 29, currency: "USD" }, annual: { amount: 290, gstPercent: 0, gstAmount: 0, total: 290, currency: "USD" } },
      { currency: "GBP", monthly: { amount: 24, gstPercent: 0, gstAmount: 0, total: 24, currency: "GBP" }, annual: null },
    ]);
    expect("prices" in plans.find((p) => p.id === local.id)!).toBe(false);
  });
});

describe("a business abroad pays in its own currency", () => {
  it("quotes and orders a US yearly plan in dollars at 0% tax", async () => {
    const { basic } = await setup();
    const us = await business("US");
    const quote = await q(us, basic.id, "ANNUAL");
    expect([quote.total, quote.gstPercent, quote.gstAmount, quote.currency]).toStrictEqual([290, 0, 0, "USD"]);
    await startCheckout({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const order = calls.find((c) => c.path === "/orders")!.body!;
    expect([order.amount, order.currency]).toStrictEqual([29000, "USD"]);
    const row = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } });
    expect([row.currency, Number(row.total), Number(row.gstAmount)]).toStrictEqual(["USD", 290, 0]);
  });

  it("makes a dollar Razorpay plan for US auto-pay, and reuses it", async () => {
    const { basic } = await setup();
    const us = await business("US");
    await startAutoPayCheckout({ businessId: us, productKey: KEY, planId: basic.id, buyer });
    const plan = calls.find((c) => c.path === "/plans")!.body as { item: { amount: number; currency: string } };
    expect(plan.item).toMatchObject({ amount: 2900, currency: "USD" });
    const rows = await prisma.razorpayPlan.findMany({ where: { planId: basic.id } });
    expect(rows.map((r) => [r.currency, r.amountPaise])).toStrictEqual([["USD", 2900]]);
    expect((await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } })).currency).toBe("USD");
    const us2 = await business("US");
    calls = [];
    await startAutoPayCheckout({ businessId: us2, productKey: KEY, planId: basic.id, buyer });
    expect(calls.some((c) => c.path === "/plans")).toBe(false);
  });

  it("does not sell to a country with no price", async () => {
    const { basic } = await setup();
    const ca = await business("CA");
    await expect(q(ca, basic.id, "MONTHLY")).rejects.toThrow(NOT_ON_SALE);
    await expect(startCheckout({ businessId: ca, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer })).rejects.toThrow(NOT_ON_SALE);
    await expect(startAutoPayCheckout({ businessId: ca, productKey: KEY, planId: basic.id, buyer })).rejects.toThrow(NOT_ON_SALE);
  });

  it("does not sell a plan that has no price in the business's currency", async () => {
    const { local } = await setup();
    const us = await business("US");
    await expect(q(us, local.id, "MONTHLY")).rejects.toThrow("That plan is not available.");
  });

  it("takes a percent coupon abroad, refuses a rupee coupon abroad, and keeps the rupee coupon in India", async () => {
    const { basic } = await setup();
    await prisma.coupon.create({ data: { code: "W9TEN", kind: "PERCENT", value: 10 } });
    await prisma.coupon.create({ data: { code: "W9FIXED", kind: "FIXED", value: 500 } });
    const us = await business("US");
    expect((await q(us, basic.id, "ANNUAL", "W9TEN")).total).toBe(261);
    await expect(q(us, basic.id, "ANNUAL", "W9FIXED")).rejects.toThrow(RUPEE_COUPON);
    const inBiz = await business("IN");
    expect((await q(inBiz, basic.id, "ANNUAL", "W9FIXED")).discount).toBe(500);
  });
});

describe("the currency of a running subscription wins", () => {
  it("keeps dollars after the country changes, credits an upgrade in dollars, and moves to pounds once the plan has ended", async () => {
    const { basic, max } = await setup();
    const us = await business("US");
    await startCheckout({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } });
    await confirmPayment(pending.razorpayOrderId!, "pay_W_us");
    await prisma.business.update({ where: { id: us }, data: { countryCode: "GB" } });
    const row = await prisma.business.findUniqueOrThrow({ where: { id: us } });
    expect(await saleCurrencyFor(row, KEY)).toBe("USD");
    const upgrade = await q(us, max.id, "ANNUAL");
    expect(upgrade.currency).toBe("USD");
    expect(upgrade.planPrice).toBe(490);
    expect(upgrade.credit).toBeGreaterThan(280);
    await prisma.subscription.updateMany({ where: { businessId: us, endDate: null }, data: { endDate: new Date(), status: "CANCELLED" } });
    expect(await saleCurrencyFor(row, KEY)).toBe("GBP");
    expect((await q(us, max.id, "ANNUAL")).currency).toBe("GBP");
  });

  it("downgrades a US business against the dollar price list", async () => {
    const { basic, max, local } = await setup();
    const us = await business("US");
    await startCheckout({ businessId: us, productKey: KEY, planId: max.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } });
    await confirmPayment(pending.razorpayOrderId!, "pay_W_us2");
    await expect(scheduleDowngrade({ businessId: us, productKey: KEY, planId: local.id, interval: "ANNUAL" })).rejects.toThrow("That plan is not available.");
    await scheduleDowngrade({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL" });
    expect((await prisma.subscription.findFirstOrThrow({ where: { businessId: us, endDate: null } })).pendingPlanId).toBe(basic.id);
  });

  it("lists each payment with its currency in the billing view", async () => {
    const { basic } = await setup();
    const us = await business("US");
    await startCheckout({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } });
    await confirmPayment(pending.razorpayOrderId!, "pay_W_us3");
    const view = await getBillingView(us, KEY);
    expect(view.payments.map((p) => [p.total, p.currency])).toStrictEqual([[290, "USD"]]);
  });

  it("W9 Task 6: the product's own plans list (Caterly's Subscription page) carries the prices abroad; a plan without any has no prices field", async () => {
    const { basic, local } = await setup();
    const plans = await plansWithPricesAbroad(KEY);
    expect(plans.find((p) => p.id === basic.id)!.prices!.map((r) => [r.currency, r.monthly.total, r.annual?.total ?? null])).toStrictEqual([["USD", 29, 290], ["GBP", 24, null]]);
    expect("prices" in plans.find((p) => p.id === local.id)!).toBe(false);
  });

  it("W9 Task 6: the checkout answers tell the Razorpay window the currency abroad; India's answers are unchanged", async () => {
    const { basic } = await setup();
    const us = await business("US");
    const inBiz = await business("IN");
    expect((await startCheckout({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer })).currency).toBe("USD");
    expect((await startAutoPayCheckout({ businessId: us, productKey: KEY, planId: basic.id, buyer })).currency).toBe("USD");
    expect("currency" in (await startCheckout({ businessId: inBiz, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer }))).toBe(false);
    expect("currency" in (await startAutoPayCheckout({ businessId: inBiz, productKey: KEY, planId: basic.id, buyer }))).toBe(false);
  });

  it("W9 Task 6: Ops's Payment received notice names the payment's own currency; India's text is unchanged", async () => {
    const { basic } = await setup();
    for (const [code, payId] of [["US", "pay_W_t6us"], ["IN", "pay_W_t6in"]]) {
      const biz = await business(code);
      await startCheckout({ businessId: biz, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
      const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: biz } });
      await confirmPayment(pending.razorpayOrderId!, payId);
    }
    const bodies = (await prisma.notification.findMany({ where: { productKey: KEY, kind: "payment.received" }, orderBy: { createdAt: "asc" } })).map((n) => n.body.replace(/invoice \S+\)/, "invoice X)"));
    expect(bodies).toStrictEqual(["Basic: $290 (invoice X).", "Basic: ₹11,788.2 (invoice X)."]);
    // The owner's "payment received" message carries the currency abroad only; India's variables are as before.
    const sent = await prisma.messageLog.findMany({ where: { productKey: KEY, template: "payment_received", channel: "EMAIL" }, orderBy: { createdAt: "asc" }, select: { variables: true } });
    expect(sent.map((m) => (m.variables as Record<string, unknown>).currency ?? "none")).toStrictEqual(["USD", "none"]);
  });
});

describe("payment methods abroad", () => {
  it("refuses a new UPI id for a business abroad", async () => {
    await setup();
    const us = await business("US");
    await expect(startMakePrimary({ businessId: us, productKey: KEY, newMethod: "upi" }, { keyId: "k", keySecret: "s", webhookSecret: "w" })).rejects.toThrow("UPI is only for businesses in India.");
  });
});

describe("W9 Task 5: plan invoice and credit note abroad", () => {
  const usBuyer: Buyer = { name: "Lone Star Catering", addressLine1: "1 Main St", addressLine2: null, city: "Austin", state: "TX", postalCode: "78701", country: "United States", gstin: null };
  const EXPORT = "Supply meant for export under LUT without payment of IGST.";
  const text = (bytes: ArrayBuffer) => pdfTextLines(bytes).map((l) => l.replace(/^p\d+ \S+ \S+ @\S+ /, ""));
  async function paid(countryCode: string, planId: string, who: Buyer, payId: string) {
    const biz = await business(countryCode);
    await startCheckout({ businessId: biz, productKey: KEY, planId, interval: "ANNUAL", buyer: who });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: biz } });
    await confirmPayment(pending.razorpayOrderId!, payId);
    return prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: pending.id } });
  }

  it("a dollar invoice prints dollars, one Tax (0%) line, the US address, and no GST or export line when none is set", async () => {
    const { basic } = await setup();
    const p = await paid("US", basic.id, usBuyer, "pay_W_t5a");
    const snap = p.invoiceSnapshot as unknown as InvoiceSnapshot;
    expect([snap.currency, snap.gst]).toStrictEqual(["USD", { kind: "NONE", lines: [{ label: "Tax (0%)", amount: 0 }] }]);
    const t = text((await renderPaymentInvoice(p.id))!.bytes);
    for (const want of ["$290.00", "$0.00", "Tax (0%)", "Currency: USD ($)", "1 Main St", "Austin, TX 78701", "United States"]) expect(t).toContain(want);
    const all = t.join("\n");
    for (const never of ["CGST", "SGST", "IGST", "Rs.", "INR", "LUT"]) expect(all).not.toContain(never);
    // Only the seller's own GSTIN: the buyer abroad has none, so no GSTIN line of its own.
    const gstinLines = t.filter((l) => l.includes("GSTIN:"));
    expect(gstinLines).toHaveLength(1);
    expect(gstinLines[0].startsWith("GSTIN: 29AAAAA0000A1Z5")).toBe(true);
  });

  it("prints the export wording and LUT, frozen on the day it was paid; India never gets them", async () => {
    const { basic } = await setup();
    await prisma.platformBillingProfile.update({ where: { id: "platform" }, data: { exportNote: EXPORT, lutNumber: "AD290000000001" } });
    const us = await paid("US", basic.id, usBuyer, "pay_W_t5b");
    const india = await paid("IN", basic.id, buyer, "pay_W_t5c");
    // Changed afterwards: an invoice already issued keeps what it was paid with.
    await prisma.platformBillingProfile.update({ where: { id: "platform" }, data: { exportNote: "Something else.", lutNumber: null } });
    expect(text((await renderPaymentInvoice(us.id))!.bytes)).toContain(`${EXPORT} LUT: AD290000000001`);
    const snap = india.invoiceSnapshot as unknown as Record<string, unknown>;
    expect(["currency", "exportNote", "lutNumber"].filter((k) => k in snap)).toStrictEqual([]);
    const indiaText = text((await renderPaymentInvoice(india.id))!.bytes).join("\n");
    expect(indiaText).not.toContain("LUT");
    expect(indiaText).toContain("Currency: INR (Rs.)");
  });

  it("a pound credit note for half a refund prints pounds and Tax (0%)", async () => {
    const { max } = await setup();
    const p = await paid("GB", max.id, { ...usBuyer, city: "London", state: null, postalCode: "SW1A 1AA", country: "United Kingdom" }, "pay_W_t5d");
    expect([p.currency, Number(p.total)]).toStrictEqual(["GBP", 390]);
    const request = await requestRefund({ paymentId: p.id, businessId: p.businessId, reason: "Closed" });
    const fakeRefund = (async () => new Response(JSON.stringify({ id: "rfnd_W_t5", status: "processed" }), { status: 200 })) as typeof fetch;
    const refund = await approveRefund({ requestId: request.id, totalRupees: 195, endMode: "KEEP_TO_PERIOD_END", actorUserId: null }, fakeRefund, { keyId: "k", keySecret: "s", webhookSecret: "" });
    const t = text((await renderCreditNote(refund.id))!.bytes);
    for (const want of ["£195.00", "£0.00", "Tax (0%)", "Currency: GBP (£)", "London", "SW1A 1AA", "United Kingdom", "Refund Amount (before tax)"]) expect(t).toContain(want);
    expect(t.join("\n")).not.toMatch(/IGST|CGST|Rs\./);
  });

  it("the seller screen keeps the export wording to 500 characters and the LUT to 50", async () => {
    const profile = await prisma.platformBillingProfile.findUniqueOrThrow({ where: { id: "platform" } });
    const input = Object.fromEntries(Object.entries(profile).map(([k, v]) => [k, v == null || v instanceof Date ? "" : String(v)])) as unknown as ProfileInput;
    await expect(saveProfile({ ...input, exportNote: "x".repeat(501), lutNumber: "" }, null)).rejects.toThrow(new ProfileError("Export wording is at most 500 characters."));
    await expect(saveProfile({ ...input, exportNote: "", lutNumber: "L".repeat(51) }, null)).rejects.toThrow(new ProfileError("LUT number is at most 50 characters."));
    const saved = await saveProfile({ ...input, exportNote: `  ${EXPORT} `, lutNumber: " AD290000000001 " }, null);
    expect([saved.exportNote, saved.lutNumber]).toStrictEqual([EXPORT, "AD290000000001"]);
    expect((await saveProfile({ ...input, exportNote: " ", lutNumber: "" }, null)).exportNote).toBeNull();
  });
});

describe("W10 Task 7: the rupee value of a foreign payment", () => {
  const missing = (businessId: string) => prisma.notification.findMany({ where: { businessId, kind: "payment.inr_missing" } });
  async function paidAbroad(payId: string) {
    const { basic } = await setup();
    const us = await business("US");
    await startCheckout({ businessId: us, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: us } });
    await confirmPayment(pending.razorpayOrderId!, payId);
    return prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: pending.id } });
  }

  it("stores Razorpay's settled rupees for a dollar payment", async () => {
    rzpPayment = { currency: "USD", base_amount: 2436000 };
    const p = await paidAbroad("pay_W_t7a");
    expect([p.status, Number(p.inrTotal)]).toStrictEqual(["PAID", 24360]);
    expect(calls.filter((c) => c.path === "/payments/pay_W_t7a")).toHaveLength(1);
    expect(await missing(p.businessId)).toHaveLength(0);
  });

  it("without a base_amount the payment still stands, the kitchen is unlocked, and Ops is told once; fetching again fills it", async () => {
    rzpPayment = { currency: "USD" };
    const p = await paidAbroad("pay_W_t7b");
    expect([p.status, p.inrTotal]).toStrictEqual(["PAID", null]);
    const sub = await prisma.subscription.findFirstOrThrow({ where: { businessId: p.businessId, endDate: null } });
    expect(sub.status).toBe("ACTIVE");
    const told = await missing(p.businessId);
    expect(told.map((n) => [n.severity, n.link])).toStrictEqual([["WARNING", `/payments/${p.id}`]]);
    // Still missing: no second notice.
    expect(await refetchInrTotal(p.id, null)).toBeNull();
    expect(await missing(p.businessId)).toHaveLength(1);
    rzpPayment = { currency: "USD", base_amount: 2436000 };
    expect(await refetchInrTotal(p.id, null)).toBe(24360);
    expect(Number((await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: p.id } })).inrTotal)).toBe(24360);
  });

  it("a Razorpay that does not answer leaves the payment paid, with the rupee value missing", async () => {
    rzpPayment = "down";
    const p = await paidAbroad("pay_W_t7c");
    expect([p.status, p.inrTotal]).toStrictEqual(["PAID", null]);
    expect(await missing(p.businessId)).toHaveLength(1);
  });

  it("a rupee payment's value is its total, with no extra call to Razorpay", async () => {
    const { basic } = await setup();
    const india = await business("IN");
    await startCheckout({ businessId: india, productKey: KEY, planId: basic.id, interval: "ANNUAL", buyer });
    const pending = await prisma.subscriptionPayment.findFirstOrThrow({ where: { businessId: india } });
    calls = [];
    await confirmPayment(pending.razorpayOrderId!, "pay_W_t7d");
    const p = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: pending.id } });
    expect(Number(p.inrTotal)).toBe(Number(p.total));
    expect(calls).toStrictEqual([]);
    await expect(refetchInrTotal(p.id, null)).rejects.toThrow("This payment has no rupee amount to fetch.");
  });
});
