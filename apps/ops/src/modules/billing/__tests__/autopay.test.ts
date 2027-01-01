import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { newId, requestTarget, signedHeaders, type Buyer } from "@platterly/contract";
import { prisma } from "@/lib/db";
import { registerProduct } from "@/modules/registry/products";
import { createPlan } from "@/modules/plans/plans";
import { cancelRazorpaySubscription, createRazorpayPlan, createRazorpaySubscription, pauseRazorpaySubscription, resumeRazorpaySubscription, verifySubscriptionSignature, type PlatformRazorpay } from "../razorpay";
import { getProductBillingProfile, saveProductBillingProfile } from "../product-billing-profile";
import { cancelAutoPay, cancelScheduledDowngrade, chargeAutoPay, confirmPayment, failAutoPayCheckout, getBillingView, pauseAutoPay, resumeAutoPay, scheduleDowngrade, startAutoPayCheckout, startCheckout, verifyAutoPayCheckout } from "../billing";
import { businessDay, sendGraceNotices, sendRenewalReminders, sweepExpired } from "@/modules/subscriptions/subscriptions";
import { POST as cancelPOST } from "@/app/api/products/[productKey]/businesses/[businessId]/billing/autopay/cancel/route";
import { POST as pausePOST } from "@/app/api/products/[productKey]/businesses/[businessId]/billing/autopay/pause/route";
import { POST as webhookPOST } from "@/app/api/webhooks/razorpay/route";

const KEY = "autopaytest";
const DAY = 86_400_000;
const KEY_ID = "rzp_test_key";
const KEY_SECRET = "razorpay_key_secret";
const WEBHOOK_SECRET = "razorpay_webhook_secret";
const creds: PlatformRazorpay = { keyId: KEY_ID, keySecret: KEY_SECRET, webhookSecret: WEBHOOK_SECRET };
const manifest = { contract: 1, productKey: KEY, name: "AutoPay Test", version: "1", baseUrl: "https://x.example", entitlements: [{ key: "maxCustomers", type: "limit", label: "Customers" }], trial: { days: 7, entitlements: {} } };
const buyer: Buyer = { name: "Spice Route Caterers", addressLine1: "1 Main Rd", addressLine2: null, city: "Bengaluru", state: "Karnataka", postalCode: "560001", country: "India", gstin: "29ABCDE1234F1Z5" };

let server: Server;
let baseUrl = "";
let inboundSecret = "";
const savedEnv: Record<string, string | undefined> = {};
let profileBefore: Awaited<ReturnType<typeof prisma.platformBillingProfile.findUnique>>;

/** Razorpay as the tests see it: every call recorded, subscriptions kept in `rz` so a test can set their dates and status. */
let calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
let rz: Record<string, { status: string; current_start: number | null; current_end: number | null }> = {};
/** The subscription's invoices; a paid one carries the real charge's payment id. */
let inv: Record<string, { status: string; payment_id: string | null }[]> = {};
let counter = 0;
const realFetch = globalThis.fetch;
function fakeRazorpay(): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (!url.startsWith("https://api.razorpay.com/")) return realFetch(input, init);
    const path = url.slice("https://api.razorpay.com/v1".length);
    calls.push({ method: init?.method ?? "GET", path, body: init?.body ? JSON.parse(String(init.body)) : null });
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
    if (path === "/plans") return json({ id: `plan_T${++counter}` });
    if (path === "/customers") return json({ id: `cust_T${++counter}` });
    if (path === "/orders") return json({ id: `order_T${++counter}` });
    if (path === "/subscriptions") {
      const id = `sub_T${++counter}`;
      rz[id] = { status: "created", current_start: null, current_end: null };
      return json({ id, ...rz[id] });
    }
    const invoices = path.match(/^\/invoices\?subscription_id=(sub_\w+)$/);
    if (invoices) return json({ items: inv[invoices[1]] ?? [] });
    const m = path.match(/^\/subscriptions\/(sub_\w+)(?:\/(cancel|pause|resume))?$/);
    if (m && rz[m[1]]) {
      if (m[2]) rz[m[1]].status = { cancel: "cancelled", pause: "paused", resume: "active" }[m[2]]!;
      return json({ id: m[1], ...rz[m[1]] });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
}

const secs = (d: Date) => Math.floor(d.getTime() / 1000);
const businessId = () => `biz_${Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32)}`;

// Webhooks in this file land in the payment log; rows written since the file started are its own.
const startedAt = new Date();

async function clean() {
  await prisma.razorpayEvent.deleteMany({ where: { receivedAt: { gte: startedAt } } });
  await prisma.messageLog.deleteMany({ where: { productKey: KEY } });
  await prisma.notification.deleteMany({ where: { productKey: KEY } });
  await prisma.subscriptionPayment.deleteMany({ where: { productKey: KEY } });
  await prisma.subscription.deleteMany({ where: { productKey: KEY } });
  await prisma.razorpayPlan.deleteMany({ where: { plan: { productKey: KEY } } });
  await prisma.business.deleteMany({ where: { name: { startsWith: "AutoPayTest" } } });
  await prisma.plan.deleteMany({ where: { productKey: KEY } });
  await prisma.product.deleteMany({ where: { key: KEY } });
}

async function setup() {
  const pro = await createPlan({ productKey: KEY, code: "pro", name: "Pro", isTrial: false, priceMonthly: 3000, priceAnnual: 33000, gstPercent: 18, highlights: [], entitlements: { maxCustomers: 100 } }, null);
  const lite = await createPlan({ productKey: KEY, code: "lite", name: "Lite", isTrial: false, priceMonthly: 1000, priceAnnual: null, gstPercent: 18, highlights: [], entitlements: { maxCustomers: 10 } }, null);
  const id = businessId();
  await prisma.business.create({ data: { id, name: "AutoPayTest Kitchen", ownerEmail: "o@example.test", ownerPhone: "9845671203", ownerName: "O", products: { create: { productKey: KEY } } } });
  return { pro, lite, biz: id };
}

beforeAll(async () => {
  for (const k of ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]) savedEnv[k] = process.env[k];
  profileBefore = await prisma.platformBillingProfile.findUnique({ where: { id: "platform" } });
  // The product's own address: snapshots after each charge land here and are answered as delivered.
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
  rz = {};
  inv = {};
  counter = 0;
  process.env.RAZORPAY_KEY_ID = KEY_ID;
  process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  vi.stubGlobal("fetch", fakeRazorpay());
  const { secrets } = await registerProduct({ key: KEY, name: "AutoPay Test", baseUrl, actorUserId: null });
  inboundSecret = secrets.inbound;
  await prisma.product.update({ where: { key: KEY }, data: { manifest } });
  await prisma.platformBillingProfile.upsert({ where: { id: "platform" }, create: { id: "platform", legalName: "Platterly Pvt Ltd", state: "Karnataka", stateCode: "29", gstin: "29AAAAA0000A1Z5", invoicePrefix: "FP" }, update: { legalName: "Platterly Pvt Ltd", state: "Karnataka", stateCode: "29", gstin: "29AAAAA0000A1Z5", invoicePrefix: "FP" } });
});
afterEach(clean);

describe("the Razorpay client", () => {
  it("makes a plan that bills every 30 days for the price with GST, and a subscription on it", async () => {
    expect(await createRazorpayPlan(creds, { name: "Pro (every 30 days)", amountPaise: 354000 })).toEqual({ id: "plan_T1" });
    expect(calls[0]).toEqual({ method: "POST", path: "/plans", body: { period: "daily", interval: 30, item: { name: "Pro (every 30 days)", amount: 354000, currency: "INR" } } });
    const sub = await createRazorpaySubscription(creds, { razorpayPlanId: "plan_T1", notes: { businessId: "b" } });
    expect(sub.id).toBe("sub_T2");
    expect(calls[1].body).toEqual({ plan_id: "plan_T1", total_count: 120, customer_notify: 1, notes: { businessId: "b" } });
  });

  it("pauses, resumes and cancels (now or at the end of the cycle)", async () => {
    const { id } = await createRazorpaySubscription(creds, { razorpayPlanId: "plan_X", notes: {} });
    await pauseRazorpaySubscription(creds, id);
    await resumeRazorpaySubscription(creds, id);
    await cancelRazorpaySubscription(creds, id, true);
    expect(calls.slice(1).map((c) => [c.path, c.body])).toEqual([[`/subscriptions/${id}/pause`, { pause_at: "now" }], [`/subscriptions/${id}/resume`, { resume_at: "now" }], [`/subscriptions/${id}/cancel`, { cancel_at_cycle_end: 1 }]]);
  });

  it("checks the auto-pay checkout signature: HMAC of payment id | subscription id", () => {
    const signature = createHmac("sha256", KEY_SECRET).update("pay_1|sub_1").digest("hex");
    expect(verifySubscriptionSignature({ razorpaySubscriptionId: "sub_1", razorpayPaymentId: "pay_1", signature }, KEY_SECRET)).toBe(true);
    expect(verifySubscriptionSignature({ razorpaySubscriptionId: "sub_2", razorpayPaymentId: "pay_1", signature }, KEY_SECRET)).toBe(false);
  });
});

const subSig = (subId: string, payId: string) => createHmac("sha256", KEY_SECRET).update(`${payId}|${subId}`).digest("hex");
/** Razorpay has charged: the subscription's current cycle is [start, start + 30 days). */
/** Sets the business's subscription period end, so a test controls the time of day the plan ends. */
const pinPeriodEnd = (businessId: string, end: Date) => prisma.subscription.updateMany({ where: { businessId, productKey: KEY }, data: { currentPeriodEnd: end } });

const cycle = (subId: string, start: Date) => {
  rz[subId] = { status: "active", current_start: secs(start), current_end: secs(new Date(start.getTime() + 30 * DAY)) };
  return { periodStart: new Date(secs(start) * 1000), periodEnd: new Date(rz[subId].current_end! * 1000) };
};

describe("auto-pay checkout and charges", () => {
  it("refuses auto-pay without the webhook secret (every renewal would be lost)", async () => {
    const { pro, biz } = await setup();
    process.env.RAZORPAY_WEBHOOK_SECRET = "";
    await expect(startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer })).rejects.toThrow(/Auto-pay is not switched on yet/);
    expect(calls).toHaveLength(0);
  });

  it("starts a subscription on a Razorpay plan made once per plan and price, with a PENDING payment", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(a).toMatchObject({ kind: "subscription", keyId: KEY_ID, razorpaySubscriptionId: "sub_T3", amountPaise: 354000 });
    await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(calls.filter((c) => c.path === "/plans")).toHaveLength(1);
    await prisma.plan.update({ where: { id: pro.id }, data: { priceMonthly: 3500 } });
    const last = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(calls.filter((c) => c.path === "/plans").map((c) => (c.body!.item as { amount: number }).amount)).toEqual([354000, 413000]);
    const payment = await prisma.subscriptionPayment.findFirstOrThrow({ where: { razorpaySubscriptionId: last.razorpaySubscriptionId } });
    expect(payment).toMatchObject({ status: "PENDING", interval: "MONTHLY", razorpayOrderId: null });
  });

  it("verifying the first charge: one payment, one invoice, Razorpay's dates, auto-pay ACTIVE", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const cycleNow = cycle(a.razorpaySubscriptionId, new Date());
    const { periodEnd } = cycleNow;
    // E-mandate (Razorpay test mode, 2026-10-23): the window's payment is the ₹0 mandate; the charge is the invoice's payment.
    inv[a.razorpaySubscriptionId] = [{ status: "paid", payment_id: "pay_charge" }];
    await expect(verifyAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", signature: "0".repeat(64) })).rejects.toThrow(/could not verify/);
    const paid = await verifyAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", signature: subSig(a.razorpaySubscriptionId, "pay_1") });
    expect(paid).toMatchObject({ status: "PAID", razorpayPaymentId: "pay_charge" });
    // The same charge's subscription.charged webhook finds it recorded: still one payment, one invoice.
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_charge", ...cycleNow });
    expect(await prisma.subscriptionPayment.count({ where: { razorpaySubscriptionId: a.razorpaySubscriptionId, status: "PAID" } })).toBe(1);
    expect(paid!.invoiceNumber).toBeTruthy();
    const sub = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    expect(sub).toMatchObject({ status: "ACTIVE", planId: pro.id, billingInterval: "MONTHLY", razorpaySubscriptionId: a.razorpaySubscriptionId, autoPay: "ACTIVE" });
    expect(sub.currentPeriodEnd!.getTime()).toBe(periodEnd.getTime());
  });

  it("a signed checkout whose mandate failed (subscription still created) is a setup not finished, not one on its way", async () => {
    // Razorpay test mode, "Payment successful but e-Mandate failed" (2026-10-23): the window calls the success handler with a
    // valid signature, but the payment is ₹0 and the subscription stays created, so no charge will ever come.
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const result = await verifyAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_m", signature: subSig(a.razorpaySubscriptionId, "pay_m") });
    expect(result).toMatchObject({ status: "FAILED", failureReason: "not_finished" });
    expect(await prisma.subscription.count({ where: { businessId: biz, razorpaySubscriptionId: a.razorpaySubscriptionId } })).toBe(0);
    // Mandate taken, charge not yet in: still on its way.
    const b = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    rz[b.razorpaySubscriptionId] = { status: "authenticated", current_start: null, current_end: null };
    expect(await verifyAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: b.razorpaySubscriptionId, razorpayPaymentId: "pay_n", signature: subSig(b.razorpaySubscriptionId, "pay_n") })).toMatchObject({ status: "PENDING" });
    // A cycle but no paid invoice yet: the webhook settles it.
    cycle(b.razorpaySubscriptionId, new Date());
    expect(await verifyAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: b.razorpaySubscriptionId, razorpayPaymentId: "pay_n", signature: subSig(b.razorpaySubscriptionId, "pay_n") })).toMatchObject({ status: "PENDING" });
  });

  it("a renewal takes the product's current billing profile, so an edit made in the Account reaches the next invoice and is not overwritten", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const first = cycle(a.razorpaySubscriptionId, new Date());
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_p1", ...first });
    // The first payment created the product's profile; the Admin then edits it in the Account.
    const created = (await getProductBillingProfile(biz, KEY))!;
    expect(created).toMatchObject({ city: "Bengaluru", source: "payment", version: 1 });
    const { businessId: _b, productKey: _k, version: _v, source: _s, updatedAt: _u, ...fields } = created;
    void _b; void _k; void _v; void _s; void _u;
    await saveProductBillingProfile({ businessId: biz, productKey: KEY, fields: { ...fields, city: "Mysuru", gstin: null }, baseVersion: 1, source: "account" });
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_p2", ...cycle(a.razorpaySubscriptionId, first.periodEnd) });
    const renewal = await prisma.subscriptionPayment.findUniqueOrThrow({ where: { razorpayPaymentId: "pay_p2" } });
    expect((renewal.invoiceSnapshot as unknown as { buyer: Buyer }).buyer).toMatchObject({ city: "Mysuru", gstin: null });
    // The edit stays marked as the Admin's own: the renewal carried it forward and did not rewrite it.
    expect(await getProductBillingProfile(biz, KEY)).toMatchObject({ city: "Mysuru", gstin: null, source: "account", version: 2 });
  });

  it("a later charge is a new payment that renews the same subscription in place; the same charge twice changes nothing", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const first = cycle(a.razorpaySubscriptionId, new Date());
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...first });
    const second = cycle(a.razorpaySubscriptionId, first.periodEnd);
    await Promise.allSettled([
      chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...second, capturedPaise: 354000 }),
      chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...second, capturedPaise: 354000 }),
    ]);
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...second });
    const paid = await prisma.subscriptionPayment.findMany({ where: { businessId: biz, status: "PAID" }, orderBy: { paidAt: "asc" } });
    expect(paid.map((p) => p.razorpayPaymentId)).toEqual(["pay_1", "pay_2"]);
    expect(new Set(paid.map((p) => p.invoiceNumber)).size).toBe(2);
    const subs = await prisma.subscription.findMany({ where: { businessId: biz } });
    expect(subs).toHaveLength(1);
    expect(subs[0].currentPeriodEnd!.getTime()).toBe(second.periodEnd.getTime());
  });

  it("an unknown subscription or a wrong amount records nothing", async () => {
    const { pro, biz } = await setup();
    expect(await chargeAutoPay({ razorpaySubscriptionId: "sub_nope", razorpayPaymentId: "pay_9", periodStart: new Date(), periodEnd: new Date() })).toBeNull();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(a.razorpaySubscriptionId, new Date()), capturedPaise: 5 })).toBeNull();
    expect(await prisma.subscriptionPayment.count({ where: { businessId: biz, status: "PAID" } })).toBe(0);
  });

  it("a kitchen already paid once on the same plan is charged at once: no start_at", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "MONTHLY", buyer });
    await confirmPayment(razorpayOrderId, "pay_once");
    await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(calls.find((c) => c.path === "/subscriptions")!.body).not.toHaveProperty("start_at");
  });

  it("refuses a second auto-pay on the plan it is already on", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(a.razorpaySubscriptionId, new Date()) });
    await expect(startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer })).rejects.toThrow(/already on/);
  });

  // #170: Razorpay's stop event never reached us, so the row still says auto-pay is on although the kitchen is locked.
  it("a locked kitchen can buy the same plan again; during the grace days it is still refused", async () => {
    const { pro, biz } = await setup();
    const old = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await chargeAutoPay({ razorpaySubscriptionId: old.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(old.razorpaySubscriptionId, new Date()) });
    const endedDaysAgo = (days: number) => prisma.subscription.updateMany({ where: { businessId: biz, endDate: null }, data: { currentPeriodEnd: new Date(Date.now() - days * 86_400_000) } });
    await endedDaysAgo(6);
    await expect(startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer })).rejects.toThrow(/already on/);
    await endedDaysAgo(8);
    const again = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await chargeAutoPay({ razorpaySubscriptionId: again.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...cycle(again.razorpaySubscriptionId, new Date()) });
    expect(calls.filter((c) => c.path === `/subscriptions/${old.razorpaySubscriptionId}/cancel`)).toHaveLength(1); // the old one can never charge again
    const current = await prisma.subscription.findMany({ where: { businessId: biz, endDate: null } });
    expect(current).toMatchObject([{ planId: pro.id, autoPay: "ACTIVE", razorpaySubscriptionId: again.razorpaySubscriptionId }]);
  });

  it("upgrade: the old auto-pay is cancelled only once the new first charge succeeds", async () => {
    const { pro, lite, biz } = await setup();
    const old = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: lite.id, buyer });
    await chargeAutoPay({ razorpaySubscriptionId: old.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(old.razorpaySubscriptionId, new Date()) });
    const up = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(calls.some((c) => c.path.endsWith("/cancel"))).toBe(false); // abandoned checkout: nothing touched
    await chargeAutoPay({ razorpaySubscriptionId: up.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...cycle(up.razorpaySubscriptionId, new Date()) });
    expect(calls.find((c) => c.path.endsWith("/cancel"))).toEqual({ method: "POST", path: `/subscriptions/${old.razorpaySubscriptionId}/cancel`, body: { cancel_at_cycle_end: 0 } });
    const current = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    expect(current).toMatchObject({ planId: pro.id, razorpaySubscriptionId: up.razorpaySubscriptionId });
  });

  it("monthly to yearly: the yearly order renews on top and the monthly auto-pay stops", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(a.razorpaySubscriptionId, new Date()) });
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "ANNUAL", buyer });
    await confirmPayment(razorpayOrderId, "pay_year");
    expect(calls.some((c) => c.path === `/subscriptions/${a.razorpaySubscriptionId}/cancel`)).toBe(true);
    expect(await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } })).toMatchObject({ billingInterval: "ANNUAL", razorpaySubscriptionId: null, autoPay: null });
  });
});

describe("failed or unfinished auto-pay setup", () => {
  it("records the failure on the PENDING payment and leaves the plan and its days alone", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "MONTHLY", buyer });
    await confirmPayment(razorpayOrderId, "pay_once");
    const before = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const failed = await failAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, reason: "declined", detail: "Bank declined it." });
    expect(failed).toMatchObject({ status: "FAILED", failureReason: "declined", razorpaySubscriptionId: a.razorpaySubscriptionId });
    // The product's report is kept in the payment log too.
    expect(await prisma.razorpayEvent.findFirst({ where: { razorpaySubscriptionId: a.razorpaySubscriptionId } })).toMatchObject({ source: "product", type: "setup.failed", businessId: biz, eventId: null, payload: { reason: "declined", detail: "Bank declined it." }, processedAt: expect.any(Date) });
    const after = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    expect(after).toMatchObject({ id: before.id, status: "ACTIVE", razorpaySubscriptionId: null, autoPay: null });
    expect(after.currentPeriodEnd!.getTime()).toBe(before.currentPeriodEnd!.getTime());
  });

  it("ignores another business's subscription and never touches a PAID payment", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const other = businessId();
    await prisma.business.create({ data: { id: other, name: "AutoPayTest Other", ownerEmail: "p@example.test", ownerName: "P", products: { create: { productKey: KEY } } } });
    expect(await failAutoPayCheckout({ businessId: other, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, reason: "declined" })).toBeNull();
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...cycle(a.razorpaySubscriptionId, new Date()) });
    expect(await failAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, reason: "not_finished" })).toBeNull();
    expect(await prisma.subscriptionPayment.findMany({ where: { businessId: biz }, select: { status: true, failureReason: true } })).toEqual([{ status: "PAID", failureReason: null }]);
  });

  it("a charge that arrives after the failure report still pays (the kitchen tried again in the same window)", async () => {
    const { pro, biz } = await setup();
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await failAutoPayCheckout({ businessId: biz, productKey: KEY, razorpaySubscriptionId: a.razorpaySubscriptionId, reason: "declined" });
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_2", ...cycle(a.razorpaySubscriptionId, new Date()) });
    expect(await prisma.subscriptionPayment.findMany({ where: { businessId: biz }, select: { status: true, razorpayPaymentId: true } })).toEqual([{ status: "PAID", razorpayPaymentId: "pay_2" }]);
  });

  it("a new checkout cancels the previous setup that was never paid, and marks it not finished", async () => {
    const { pro, biz } = await setup();
    const first = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const cancel = calls.findIndex((c) => c.path === `/subscriptions/${first.razorpaySubscriptionId}/cancel`);
    expect(calls[cancel]?.body).toEqual({ cancel_at_cycle_end: 0 });
    expect(cancel).toBeLessThan(calls.map((c) => c.path).lastIndexOf("/subscriptions"));
    expect(await prisma.subscriptionPayment.findFirstOrThrow({ where: { razorpaySubscriptionId: first.razorpaySubscriptionId } })).toMatchObject({ status: "FAILED", failureReason: "not_finished" });
  });

  it("leaves a previous setup alone once Razorpay says it went through (its charge is on the way)", async () => {
    const { pro, biz } = await setup();
    const first = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    rz[first.razorpaySubscriptionId].status = "active";
    await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(calls.some((c) => c.path.endsWith("/cancel"))).toBe(false);
  });

  it("a cancel Razorpay refuses raises an Ops alert and the new checkout still goes ahead", async () => {
    const { pro, biz } = await setup();
    const first = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const fake = fakeRazorpay();
    vi.stubGlobal("fetch", (async (input: RequestInfo | URL, init?: RequestInit) => (String(input).endsWith("/cancel") ? new Response("no", { status: 500 }) : fake(input, init))) as typeof fetch);
    const second = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    expect(second.razorpaySubscriptionId).not.toBe(first.razorpaySubscriptionId);
    expect(await prisma.notification.count({ where: { productKey: KEY, kind: "autopay.stop_failed" } })).toBe(1);
  });
});

const hook = (event: string, sub: { id: string; status: string; current_start?: number | null; current_end?: number | null }, payment?: { id: string; amount: number; currency?: string }) => {
  const body = JSON.stringify({ event, payload: { subscription: { entity: sub }, ...(payment ? { payment: { entity: { ...payment, order_id: "order_rzp_internal" } } } : {}) } });
  return webhookPOST(new Request("http://127.0.0.1:3200/api/webhooks/razorpay", { method: "POST", body, headers: { "x-razorpay-signature": createHmac("sha256", WEBHOOK_SECRET).update(body).digest("hex") } }));
};
const mails = async (biz: string) => (await prisma.messageLog.findMany({ where: { businessId: biz, channel: "EMAIL" }, select: { template: true }, orderBy: { createdAt: "asc" } })).map((m) => m.template);

/** A kitchen on Pro with auto-pay, charged once. */
async function onAutoPay() {
  const s = await setup();
  const a = await startAutoPayCheckout({ businessId: s.biz, productKey: KEY, planId: s.pro.id, buyer });
  const first = cycle(a.razorpaySubscriptionId, new Date());
  await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_1", ...first });
  return { ...s, subId: a.razorpaySubscriptionId, first };
}

describe("Razorpay's subscription webhooks", () => {
  it("subscription.charged records the charge once, with Razorpay's dates; its payment.captured twin records nothing", async () => {
    const { biz, subId, first } = await onAutoPay();
    const next = cycle(subId, first.periodEnd);
    const entity = { id: subId, status: "active", current_start: secs(next.periodStart), current_end: secs(next.periodEnd) };
    expect((await hook("subscription.charged", entity, { id: "pay_2", amount: 354000 })).status).toBe(200);
    expect((await hook("subscription.charged", entity, { id: "pay_2", amount: 354000 })).status).toBe(200);
    expect(await prisma.subscriptionPayment.count({ where: { businessId: biz, status: "PAID" } })).toBe(2);
    expect((await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } })).currentPeriodEnd!.getTime()).toBe(next.periodEnd.getTime());
    expect((await mails(biz)).filter((t) => t === "payment_received")).toHaveLength(2);
  });

  it("pending, then halted: one email each, and the period end never moves", async () => {
    const { biz, subId, first } = await onAutoPay();
    await hook("subscription.pending", { id: subId, status: "pending" });
    await hook("subscription.pending", { id: subId, status: "pending" });
    await hook("subscription.halted", { id: subId, status: "halted" });
    const sub = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    expect(sub).toMatchObject({ autoPay: "HALTED", status: "ACTIVE" });
    expect(sub.currentPeriodEnd!.getTime()).toBe(first.periodEnd.getTime());
    expect((await mails(biz)).filter((t) => t.startsWith("autopay_"))).toEqual(["autopay_failed", "autopay_stopped"]);
  });

  it("a retry that succeeds sets auto-pay back to ACTIVE", async () => {
    const { biz, subId, first } = await onAutoPay();
    await hook("subscription.pending", { id: subId, status: "pending" });
    const next = cycle(subId, first.periodEnd);
    await hook("subscription.charged", { id: subId, status: "active", current_start: secs(next.periodStart), current_end: secs(next.periodEnd) }, { id: "pay_2", amount: 354000 });
    expect(await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } })).toMatchObject({ autoPay: "ACTIVE" });
  });

  it("an unknown subscription is answered 200 and changes nothing", async () => {
    await setup();
    expect((await hook("subscription.halted", { id: "sub_unknown", status: "halted" })).status).toBe(200);
  });
});

const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const route = (path: string, method: string, body?: unknown, secret = inboundSecret) => {
  const text = body === undefined ? "" : JSON.stringify(body);
  const url = `http://127.0.0.1:3200${path}`;
  return new Request(url, { method, headers: signedHeaders(secret, newId("command"), text, { target: requestTarget(method, url) }), body: text || undefined });
};

describe("pause and resume", () => {
  it("pause stops future charges only; resume turns them back on; each tells the owner once", async () => {
    const { biz, subId, first } = await onAutoPay();
    expect((await getBillingView(biz, KEY)).subscription!.autoPay).toEqual({ status: "ACTIVE", nextChargeAt: first.periodEnd.toISOString() });
    await pauseAutoPay(biz, KEY);
    expect(rz[subId].status).toBe("paused");
    await hook("subscription.paused", { id: subId, status: "paused" });
    const view = (await getBillingView(biz, KEY)).subscription!;
    expect(view.autoPay).toEqual({ status: "PAUSED", nextChargeAt: null });
    expect(view.currentPeriodEnd).toBe(first.periodEnd.toISOString());
    await expect(pauseAutoPay(biz, KEY)).rejects.toThrow(/not on/);
    await resumeAutoPay(biz, KEY);
    expect(rz[subId].status).toBe("active");
    expect((await mails(biz)).filter((t) => t.startsWith("autopay_"))).toEqual(["autopay_paused", "autopay_resumed"]);
    expect(await prisma.notification.count({ where: { businessId: biz, kind: "autopay.paused" } })).toBe(1);
  });

  it("a yearly or hand-assigned plan has no auto-pay to pause", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "ANNUAL", buyer });
    await confirmPayment(razorpayOrderId, "pay_y");
    expect((await getBillingView(biz, KEY)).subscription!.autoPay).toBeNull();
    await expect(pauseAutoPay(biz, KEY)).rejects.toThrow(/no auto-pay/);
  });

  it("resume is refused once the paid days have ended", async () => {
    const { biz, subId } = await onAutoPay();
    await pauseAutoPay(biz, KEY);
    await prisma.subscription.updateMany({ where: { businessId: biz, endDate: null }, data: { currentPeriodEnd: new Date(Date.now() - DAY) } });
    await expect(resumeAutoPay(biz, KEY)).rejects.toThrow(/paid days have ended/);
    expect(rz[subId].status).toBe("paused");
  });

  it("the pause route is signed by the product and scoped to its business", async () => {
    const { biz } = await onAutoPay();
    const path = `/api/products/${KEY}/businesses/${biz}/billing/autopay/pause`;
    expect((await pausePOST(route(path, "POST", undefined, "wrong"), params({ productKey: KEY, businessId: biz }))).status).toBe(401);
    expect((await pausePOST(route(path, "POST"), params({ productKey: KEY, businessId: biz }))).status).toBe(200);
  });
});

describe("cancel subscription", () => {
  it("stops charges now for good, keeps the paid days, and tells staff once", async () => {
    const { biz, subId, first } = await onAutoPay();
    await cancelAutoPay(biz, KEY);
    expect(calls.at(-1)).toEqual({ method: "POST", path: `/subscriptions/${subId}/cancel`, body: { cancel_at_cycle_end: 0 } });
    const view = (await getBillingView(biz, KEY)).subscription!;
    expect(view.autoPay).toEqual({ status: "CANCELLED", nextChargeAt: null });
    expect(view.currentPeriodEnd).toBe(first.periodEnd.toISOString());
    expect(await prisma.notification.count({ where: { businessId: biz, kind: "autopay.cancelled" } })).toBe(1);
    expect(await mails(biz)).not.toContain("downgrade_approval");
    await expect(cancelAutoPay(biz, KEY)).rejects.toThrow(/not on/);
    await expect(resumeAutoPay(biz, KEY)).rejects.toThrow(/not paused/);
    await hook("subscription.cancelled", { id: subId, status: "cancelled" });
    expect(await prisma.notification.count({ where: { businessId: biz, kind: "autopay.cancelled" } })).toBe(1);
  });

  it("a paused subscription can be cancelled too", async () => {
    const { biz, subId } = await onAutoPay();
    await pauseAutoPay(biz, KEY);
    await cancelAutoPay(biz, KEY);
    expect(rz[subId].status).toBe("cancelled");
    expect((await getBillingView(biz, KEY)).subscription!.autoPay!.status).toBe("CANCELLED");
  });

  it("is refused while a lower plan is waiting, since auto-pay already stops at the end of the cycle", async () => {
    const { lite, biz } = await onAutoPay();
    await scheduleDowngrade({ businessId: biz, productKey: KEY, planId: lite.id, interval: "MONTHLY" });
    await expect(cancelAutoPay(biz, KEY)).rejects.toThrow(/lower plan is already waiting/);
  });

  it("changes nothing when Razorpay cannot stop it, so the kitchen can try again", async () => {
    const { biz } = await onAutoPay();
    const down = (async () => new Response("{}", { status: 500 })) as unknown as typeof fetch;
    await expect(cancelAutoPay(biz, KEY, down)).rejects.toThrow();
    expect((await getBillingView(biz, KEY)).subscription!.autoPay!.status).toBe("ACTIVE");
    expect(await prisma.notification.count({ where: { businessId: biz, kind: "autopay.cancelled" } })).toBe(0);
  });

  it("a yearly plan has no auto-pay to cancel", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "ANNUAL", buyer });
    await confirmPayment(razorpayOrderId, "pay_yc");
    await expect(cancelAutoPay(biz, KEY)).rejects.toThrow(/no auto-pay/);
  });

  it("the cancel route is signed by the product and scoped to its business", async () => {
    const { biz } = await onAutoPay();
    const path = `/api/products/${KEY}/businesses/${biz}/billing/autopay/cancel`;
    expect((await cancelPOST(route(path, "POST", undefined, "wrong"), params({ productKey: KEY, businessId: biz }))).status).toBe(401);
    expect((await cancelPOST(route(path, "POST"), params({ productKey: KEY, businessId: biz }))).status).toBe(200);
    expect((await getBillingView(biz, KEY)).subscription!.autoPay!.status).toBe("CANCELLED");
  });
});

describe("downgrade with auto-pay", () => {
  it("stops the current auto-pay at the end of the cycle, and asks the owner to approve the new one when it ends", async () => {
    const { lite, biz, subId } = await onAutoPay();
    await scheduleDowngrade({ businessId: biz, productKey: KEY, planId: lite.id, interval: "MONTHLY" });
    expect(calls.at(-1)).toEqual({ method: "POST", path: `/subscriptions/${subId}/cancel`, body: { cancel_at_cycle_end: 1 } });
    expect((await getBillingView(biz, KEY)).subscription!.autoPay).toEqual({ status: "ACTIVE", nextChargeAt: null });
    await expect(cancelScheduledDowngrade(biz, KEY)).rejects.toThrow(/can't be undone/);
    await hook("subscription.cancelled", { id: subId, status: "cancelled" });
    expect(await mails(biz)).toContain("downgrade_approval");
  });

  it("changing the lower plan again does not ask Razorpay to cancel twice", async () => {
    const { lite, biz } = await onAutoPay();
    await scheduleDowngrade({ businessId: biz, productKey: KEY, planId: lite.id, interval: "MONTHLY" });
    await scheduleDowngrade({ businessId: biz, productKey: KEY, planId: lite.id, interval: "MONTHLY" });
    expect(calls.filter((c) => c.path.endsWith("/cancel"))).toHaveLength(1);
  });
});

describe("grace and lock with auto-pay", () => {
  it("at lock, the Razorpay subscription is cancelled now so a late retry can never charge a locked kitchen", async () => {
    const { biz, subId } = await onAutoPay();
    await hook("subscription.pending", { id: subId, status: "pending" });
    const sub = await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } });
    await sweepExpired(new Date(sub.currentPeriodEnd!.getTime() + 8 * DAY), KEY);
    expect(rz[subId].status).toBe("cancelled");
    expect(await prisma.subscription.findUniqueOrThrow({ where: { id: sub.id } })).toMatchObject({ status: "LOCKED", autoPay: "CANCELLED" });
    expect(await mails(biz)).toContain("plan_locked");
  });

  it("the grace email for a paused subscription says Resume", async () => {
    const { biz, first } = await onAutoPay();
    await pauseAutoPay(biz, KEY);
    await sendGraceNotices(new Date(first.periodEnd.getTime() + DAY), KEY);
    const log = await prisma.messageLog.findFirstOrThrow({ where: { businessId: biz, template: "plan_grace" } });
    expect(JSON.stringify(log)).toContain("paused");
  });
});

describe("renewal reminders", () => {
  it("yearly: 30, 7, 1 and 0 days before, once each; monthly auto-pay: the heads-up and charging today", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "ANNUAL", buyer });
    const paid = await confirmPayment(razorpayOrderId, "pay_y");
    // IST calendar days. `at(d, h)` is h o'clock IST, d calendar days before the period end's IST day. The end is pinned to 2 pm IST
    // so the test doesn't depend on the time of day it runs (#97).
    const IST = 5.5 * 3_600_000;
    const endDay = Math.floor((paid!.periodEnd!.getTime() + IST) / DAY);
    await pinPeriodEnd(biz, new Date(endDay * DAY - IST + 14 * 3_600_000));
    const at = (daysBefore: number, hourIst: number) => new Date((endDay - daysBefore) * DAY - IST + hourIst * 3_600_000);
    for (const [d, h] of [[40, 9], [29, 9], [28, 9], [6, 9], [5, 9], [1, 9], [0, 7], [0, 9], [0, 10]]) await sendRenewalReminders(at(d, h), KEY);
    const logs = await prisma.messageLog.findMany({ where: { businessId: biz, template: "plan_renewal_due" }, orderBy: [{ createdAt: "asc" }, { channel: "asc" }] });
    expect(logs.map((l) => [(l.variables as { daysLeft: number }).daysLeft, l.channel])).toEqual([[29, "EMAIL"], [6, "EMAIL"], [6, "WHATSAPP"], [1, "EMAIL"], [0, "EMAIL"], [0, "WHATSAPP"]]);

    // A second kitchen on the same plans, paying monthly by auto-pay: the heads-up a week before, then "today" from 8 am IST.
    const other = businessId();
    await prisma.business.create({ data: { id: other, name: "AutoPayTest Monthly", ownerEmail: "m@example.test", ownerPhone: "9845671204", products: { create: { productKey: KEY } } } });
    const a = await startAutoPayCheckout({ businessId: other, productKey: KEY, planId: pro.id, buyer });
    const first = cycle(a.razorpaySubscriptionId, new Date(Math.floor((Date.now() + IST) / DAY) * DAY - IST + 14 * 3_600_000));
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_m1", ...first });
    const mEnd = Math.floor((first.periodEnd.getTime() + IST) / DAY);
    const mAt = (daysBefore: number, hourIst: number) => new Date((mEnd - daysBefore) * DAY - IST + hourIst * 3_600_000);
    for (const [d, h] of [[10, 9], [7, 9], [3, 9], [1, 9], [0, 7], [0, 9]]) await sendRenewalReminders(mAt(d, h), KEY);
    const mine = await prisma.messageLog.findMany({ where: { businessId: other, channel: "EMAIL", template: { in: ["autopay_upcoming", "autopay_today", "plan_renewal_due"] } }, orderBy: { createdAt: "asc" } });
    const lastPaid = await prisma.subscriptionPayment.findFirstOrThrow({ where: { razorpaySubscriptionId: a.razorpaySubscriptionId, status: "PAID" }, orderBy: { createdAt: "desc" } });
    expect(mine.map((l) => [l.template, (l.variables as { amount?: number }).amount])).toEqual([["autopay_upcoming", Number(lastPaid.total)], ["autopay_today", Number(lastPaid.total)]]);
  });

  it("a plan paid by hand that ends before 8 am IST gets its last reminder the day before, by day (#97)", async () => {
    const { pro, biz } = await setup();
    const { razorpayOrderId } = await startCheckout({ businessId: biz, productKey: KEY, planId: pro.id, interval: "ANNUAL", buyer });
    const paid = await confirmPayment(razorpayOrderId, "pay_y2");
    const IST = 5.5 * 3_600_000;
    const endDay = Math.floor((paid!.periodEnd!.getTime() + IST) / DAY);
    await pinPeriodEnd(biz, new Date(endDay * DAY - IST + 2 * 3_600_000)); // bought at 2 am IST, so it ends at 2 am
    const at = (daysBefore: number, hourIst: number) => new Date((endDay - daysBefore) * DAY - IST + hourIst * 3_600_000);
    for (const [d, h] of [[2, 9], [1, 7], [1, 9], [1, 23], [0, 1]]) await sendRenewalReminders(at(d, h), KEY);
    const logs = await prisma.messageLog.findMany({ where: { businessId: biz, template: "plan_renewal_due" }, orderBy: [{ createdAt: "asc" }, { channel: "asc" }] });
    expect(logs.map((l) => [(l.variables as { daysLeft: number }).daysLeft, l.channel])).toEqual([[2, "EMAIL"], [1, "EMAIL"], [1, "WHATSAPP"]]);
  });

  it("W7: businessDay in India is the old IST day count, for every 7th minute of a year", () => {
    const IST = 5.5 * 3_600_000;
    for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2027, 0, 1); t += 7 * 60_000) {
      if (businessDay(new Date(t), "Asia/Kolkata") !== Math.floor((t + IST) / DAY)) throw new Error(`differs at ${new Date(t).toISOString()}`);
    }
  });

  it("W7: a business abroad counts its days, the 8 am rule and the printed date in its own time zone", async () => {
    const { pro } = await setup();
    // A US business buys in dollars since W9, so the plan needs a dollar price (the money itself is not what this test is about).
    await prisma.planPrice.create({ data: { planId: pro.id, currency: "USD", priceMonthly: 39 } });
    const onAutoPayIn = async (zone: string, end: Date) => {
      const id = businessId();
      await prisma.business.create({ data: { id, name: "AutoPayTest LA", ownerEmail: "la@example.test", ownerPhone: "9845671205", countryCode: "US", timeZone: zone, products: { create: { productKey: KEY } } } });
      const a = await startAutoPayCheckout({ businessId: id, productKey: KEY, planId: pro.id, buyer });
      await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: `pay_la${++counter}`, ...cycle(a.razorpaySubscriptionId, new Date(Date.now() - DAY)) });
      await pinPeriodEnd(id, end);
      return id;
    };
    const sent = (id: string) => prisma.messageLog.findMany({ where: { businessId: id, channel: "EMAIL", template: { in: ["autopay_upcoming", "autopay_today"] } }, orderBy: { createdAt: "asc" } });
    // Ends 2027-01-08 00:30 in Los Angeles (08:30 UTC). The 7-day heads-up starts at midnight there on 1 January (08:00 UTC), not on India's day.
    const la = await onAutoPayIn("America/Los_Angeles", new Date("2027-01-08T08:30:00Z"));
    await sendRenewalReminders(new Date("2027-01-01T07:59:00Z"), KEY);
    expect(await sent(la)).toEqual([]);
    await sendRenewalReminders(new Date("2027-01-01T08:01:00Z"), KEY);
    expect((await sent(la)).map((l) => l.template)).toEqual(["autopay_upcoming"]);
    // W9 Task 6: the heads-up names the dollar amount it will charge.
    expect((await sent(la))[0].variables).toMatchObject({ amount: 39, currency: "USD" });
    // "Charging today" waits for 8 am in Los Angeles: 00:10 there is 13:40 in India, the same day there (the plan ends 23:30 India time).
    const today = await onAutoPayIn("America/Los_Angeles", new Date("2027-01-08T18:00:00Z"));
    await sendRenewalReminders(new Date("2027-01-08T08:10:00Z"), KEY);
    expect((await sent(today)).map((l) => l.template)).toEqual([]);
    await sendRenewalReminders(new Date("2027-01-08T16:05:00Z"), KEY);
    expect((await sent(today)).map((l) => l.template)).toEqual(["autopay_today"]);
    // The charge date is printed in Los Angeles: 21:30 on 8 January there is already 9 January in India.
    const late = await onAutoPayIn("America/Los_Angeles", new Date("2027-01-09T05:30:00Z"));
    await sendRenewalReminders(new Date("2027-01-01T08:01:00Z"), KEY);
    expect((await sent(late)).map((l) => (l.variables as { chargeOn: string }).chargeOn)).toEqual(["8 Jan 2027"]);
  });
});

describe("W9: auto-pay renewals keep their currency", () => {
  /** A US kitchen on Pro at $39 a month by auto-pay, charged once; `entity` is the next cycle's subscription.charged. */
  async function onDollarAutoPay() {
    const { pro } = await setup();
    await prisma.planPrice.create({ data: { planId: pro.id, currency: "USD", priceMonthly: 39 } });
    const biz = businessId();
    await prisma.business.create({ data: { id: biz, name: "AutoPayTest NY", ownerEmail: "ny@example.test", ownerPhone: "9845671206", countryCode: "US", products: { create: { productKey: KEY } } } });
    const a = await startAutoPayCheckout({ businessId: biz, productKey: KEY, planId: pro.id, buyer });
    const first = cycle(a.razorpaySubscriptionId, new Date());
    await chargeAutoPay({ razorpaySubscriptionId: a.razorpaySubscriptionId, razorpayPaymentId: "pay_u1", ...first });
    const next = cycle(a.razorpaySubscriptionId, first.periodEnd);
    const entity = { id: a.razorpaySubscriptionId, status: "active", current_start: secs(next.periodStart), current_end: secs(next.periodEnd) };
    return { biz, first, next, entity };
  }
  const periodEnd = async (biz: string) => (await prisma.subscription.findFirstOrThrow({ where: { businessId: biz, endDate: null } })).currentPeriodEnd!.getTime();

  it("a dollar renewal is one PAID row in dollars with no tax, and the period moves on; the same webhook again adds nothing", async () => {
    const { biz, next, entity } = await onDollarAutoPay();
    for (let i = 0; i < 2; i++) expect((await hook("subscription.charged", entity, { id: "pay_u2", amount: 3900, currency: "USD" })).status).toBe(200);
    const paid = await prisma.subscriptionPayment.findMany({ where: { businessId: biz, status: "PAID" }, orderBy: { paidAt: "asc" } });
    expect(paid.map((p) => [p.razorpayPaymentId, p.currency, Number(p.total), Number(p.gstAmount)])).toEqual([["pay_u1", "USD", 39, 0], ["pay_u2", "USD", 39, 0]]);
    // A dollar payment's rupee value comes from Razorpay's settlement (W10 Task 7), never from its own total.
    expect(paid[1].inrTotal).toBeNull();
    expect(await periodEnd(biz)).toBe(next.periodEnd.getTime());
  });

  it("a rupee charge on a dollar subscription pays nothing, keeps the period, is logged as refused and tells Ops once", async () => {
    const { biz, first, entity } = await onDollarAutoPay();
    for (let i = 0; i < 2; i++) expect((await hook("subscription.charged", entity, { id: "pay_inr", amount: 3900, currency: "INR" })).status).toBe(200);
    // Only the first charge's row: no renewal row, not even an unpaid one.
    expect((await prisma.subscriptionPayment.findMany({ where: { businessId: biz } })).map((p) => p.razorpayPaymentId)).toEqual(["pay_u1"]);
    expect(await periodEnd(biz)).toBe(first.periodEnd.getTime());
    const refused = await prisma.razorpayEvent.findMany({ where: { razorpayPaymentId: "pay_inr", error: "currency_mismatch" } });
    expect(refused.length).toBe(2);
    expect(refused.every((r) => r.businessId === biz && r.processedAt === null)).toBe(true);
    const notes = await prisma.notification.findMany({ where: { productKey: KEY, kind: "autopay.currency_mismatch" } });
    expect(notes.map((n) => [n.businessId, n.severity])).toEqual([[biz, "WARNING"]]);
  });

  it("an India renewal that names its currency (INR) is recorded as before, its rupee value its total", async () => {
    const { biz, subId, first } = await onAutoPay();
    const next = cycle(subId, first.periodEnd);
    await hook("subscription.charged", { id: subId, status: "active", current_start: secs(next.periodStart), current_end: secs(next.periodEnd) }, { id: "pay_2", amount: 354000, currency: "INR" });
    const paid = await prisma.subscriptionPayment.findMany({ where: { businessId: biz, status: "PAID" }, orderBy: { paidAt: "asc" } });
    expect(paid.map((p) => [p.currency, Number(p.total), Number(p.inrTotal)])).toEqual([["INR", 3540, 3540], ["INR", 3540, 3540]]);
    expect(await prisma.notification.count({ where: { productKey: KEY, kind: "autopay.currency_mismatch" } })).toBe(0);
  });
});
