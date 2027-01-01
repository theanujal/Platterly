import "server-only";
import { notifySafely } from "@/modules/notifications/notifications";
import { randomBytes } from "node:crypto";
import { PAID_GRACE_DAYS, countryOf, money, moneyFor, planCurrencyOf } from "@platterly/contract";
import { currencyOf, type AutoPayCheckoutAnswer, type AutoPayFailure, type AutoPayStatus, type BillingView, type Buyer, type Currency, type OrderCheckoutAnswer, type PlanOffer, type PriceView } from "@platterly/contract";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { nextInvoiceNumber } from "./numbering";
import { refundState } from "./refund-math";
import { renderPaymentInvoice } from "./invoice-pdf";
import { tellOwner } from "@/modules/messages/messages";
import { issueSnapshot, newSubscriptionId } from "@/modules/snapshots/issue";
import { INTERVAL_DAYS, formatInvoiceNumber, gstKind, gstLines, inrTotalFor, periodEndFrom, priceBreakdown, stackedCredit, type Interval, type InvoiceSnapshot, type PriceBreakdown } from "./math";
import { cancelRazorpaySubscription, createRazorpayOrder, pauseRazorpaySubscription, resumeRazorpaySubscription, createRazorpayPlan, createRazorpaySubscription, fetchPaidChargeId, fetchRazorpayPayment, fetchRazorpaySubscription, platformRazorpay, verifyCheckoutSignature, verifySubscriptionSignature, type PlatformRazorpay, type RazorpaySubscription } from "./razorpay";
import { getProfile } from "./profile";
import { createProfileFromPayment, getProductBuyer } from "./product-billing-profile";
import { recordRazorpayEvent } from "./events";
import { BillingError } from "./billing-error";
import { ensureRazorpayCustomer } from "./razorpay-customer";
import { applyCoupon, findUsableCoupon } from "./coupons";

/**
 * A business pays Platterly for its plan (ported from catering's Chunk 20, now keyed by business and product). A yearly
 * payment buys one year and is one Razorpay order; a monthly plan is auto-pay (a Razorpay subscription, `chargeAutoPay`), so
 * Razorpay charges every 30 days and each charge is one payment, one period and one invoice. A paid period that runs out locks the business (the snapshot's own dates and ops's sweep both say so).
 * Platterly's Razorpay keys are read from the environment; until they are set, checkout answers "not switched on yet".
 */
export { BillingError };

export const onlineBillingAvailable = () => platformRazorpay() !== null;

const iso = (d: Date | null) => (d ? d.toISOString() : null);
const view = (b: PriceBreakdown): PriceView => ({ amount: b.amount, gstPercent: b.gstPercent, gstAmount: b.gstAmount, total: b.total });

/** The business must be registered on the product the caller is signed in as. Anything else looks like "not found". */
export async function requireBusiness(businessId: string, productKey: string) {
  const link = await prisma.businessProduct.findUnique({ where: { businessId_productKey: { businessId, productKey } }, include: { business: true } });
  if (!link) throw new BillingError("unknown_business");
  return link.business;
}

/**
 * The paid plans a business can choose from: active, not the trial, with a monthly price set by staff. In rupees (the default) that is
 * the plan's own price, exactly as before W9. In a currency abroad it is the plan's `plan_price` row, at its tax (0%); a plan with no row
 * in that currency is not sold there.
 */
export async function listSellablePlans(productKey: string, currency: Currency = "INR"): Promise<PlanOffer[]> {
  if (currency !== "INR") return listSellablePlansAbroad(productKey, currency);
  const plans = await prisma.plan.findMany({ where: { productKey, isActive: true, isTrial: false, priceMonthly: { not: null } }, orderBy: { priceMonthly: "asc" } });
  return plans.map((plan) => {
    const gst = Number(plan.gstPercent);
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      highlights: plan.highlights,
      monthly: view(priceBreakdown(Number(plan.priceMonthly), gst)),
      annual: plan.priceAnnual === null ? null : view(priceBreakdown(Number(plan.priceAnnual), gst)),
    };
  });
}

/**
 * The currency this business buys in (W9): a running paid subscription keeps the currency it was paid in, so a business whose country
 * changes keeps paying as before until that subscription ends; otherwise the business's country decides (India and unknown: rupees).
 */
export async function saleCurrencyFor(business: { id: string; countryCode: string }, productKey: string): Promise<Currency> {
  const current = await prisma.subscription.findFirst({ where: { businessId: business.id, productKey, endDate: null, status: "ACTIVE", billingInterval: { not: null } }, select: { id: true } });
  if (current) {
    const last = await prisma.subscriptionPayment.findFirst({ where: { businessId: business.id, productKey, status: "PAID" }, orderBy: { paidAt: "desc" }, select: { currency: true } });
    if (last) return currencyOf(last.currency);
  }
  return planCurrencyOf(business.countryCode);
}

const NOT_ON_SALE = "Plans are not on sale in your country yet. Please contact Platterly.";

/** The plans this business can buy, in its currency. Abroad, a product with no price at all in that currency is "not on sale" there. */
async function sellablePlansFor(business: { id: string; countryCode: string }, productKey: string): Promise<{ currency: Currency; plans: PlanOffer[] }> {
  const currency = await saleCurrencyFor(business, productKey);
  const plans = await listSellablePlans(productKey, currency);
  if (currency !== "INR" && plans.length === 0) throw new BillingError(NOT_ON_SALE);
  return { currency, plans };
}

/** An amount for a checkout description: India word for word as before (`₹1,180`), abroad in the currency ("$29"). */
const describeAmount = (amount: number, currency: Currency, countryCode: string) => (currency === "INR" ? `₹${amount.toLocaleString("en-IN")}` : money(amount, currency, countryOf(countryCode).locale, "auto"));

async function listSellablePlansAbroad(productKey: string, currency: Currency): Promise<PlanOffer[]> {
  const rows = await prisma.planPrice.findMany({ where: { currency, plan: { productKey, isActive: true, isTrial: false } }, include: { plan: true }, orderBy: { priceMonthly: "asc" } });
  return rows.map(({ plan, ...price }) => {
    const tax = Number(price.taxPercent);
    const priced = (value: number): PriceView => ({ ...view(priceBreakdown(value, tax)), currency });
    return {
      id: plan.id,
      code: plan.code,
      name: plan.name,
      description: plan.description,
      highlights: plan.highlights,
      monthly: priced(Number(price.priceMonthly)),
      annual: price.priceAnnual === null ? null : priced(Number(price.priceAnnual)),
    };
  });
}

function priceFor(plan: PlanOffer, interval: Interval): PriceView {
  const price = interval === "ANNUAL" ? plan.annual : plan.monthly;
  if (!price) throw new BillingError("This plan is not sold yearly.");
  return price;
}

export async function getBillingView(businessId: string, productKey: string): Promise<BillingView> {
  await requireBusiness(businessId, productKey);
  const [subs, payments] = await Promise.all([
    prisma.subscription.findMany({ where: { businessId, productKey }, include: { plan: { select: { id: true, code: true, name: true } } }, orderBy: { startDate: "desc" } }),
    prisma.subscriptionPayment.findMany({ where: { businessId, productKey, status: "PAID" }, include: { plan: { select: { name: true } }, refunds: { select: { id: true, total: true, creditNoteNumber: true }, orderBy: { issuedAt: "asc" } }, refundRequests: { select: { status: true }, orderBy: { createdAt: "desc" } } }, orderBy: { paidAt: "desc" } }),
  ]);
  const current = subs.find((s) => s.endDate === null) ?? null;
  const primaryMethod = current?.razorpaySubscriptionId ? await prisma.paymentMethod.findFirst({ where: { businessId, razorpaySubscriptionId: current.razorpaySubscriptionId }, select: { label: true } }) : null;
  const pendingPlan = current?.pendingPlanId ? await prisma.plan.findUnique({ where: { id: current.pendingPlanId }, select: { name: true } }) : null;
  return {
    onlineBillingAvailable: onlineBillingAvailable(),
    subscription: current && {
      id: current.id,
      status: current.status,
      plan: current.plan,
      billingInterval: current.billingInterval,
      startDate: current.startDate.toISOString(),
      trialEndsAt: iso(current.trialEndsAt),
      currentPeriodEnd: iso(current.currentPeriodEnd),
      pending: current.pendingPlanId && pendingPlan ? { planId: current.pendingPlanId, planName: pendingPlan.name, interval: current.pendingInterval } : null,
      cancelledAt: iso(current.cancelledAt),
      autoPay: current.autoPay ? { status: current.autoPay, nextChargeAt: current.autoPay === "ACTIVE" && !current.pendingPlanId ? iso(current.currentPeriodEnd) : null } : null,
      paymentMethod: primaryMethod?.label ?? null,
    },
    history: subs.map((s) => ({ id: s.id, planName: s.plan.name, status: s.status, startDate: s.startDate.toISOString(), endDate: iso(s.endDate) })),
    payments: payments.map((p) => ({ id: p.id, planName: p.plan.name, interval: p.interval, total: Number(p.total), currency: currencyOf(p.currency), paidAt: iso(p.paidAt), periodStart: iso(p.periodStart), periodEnd: iso(p.periodEnd), invoiceNumber: p.invoiceNumber, refund: refundState({ total: Number(p.total), refunded: p.refunds.reduce((sum, r) => sum + Number(r.total), 0), pending: p.refundRequests.some((r) => r.status === "PENDING"), lastRequest: p.refundRequests[0]?.status ?? null }), creditNotes: p.refunds.map((r) => ({ id: r.id, number: r.creditNoteNumber, total: Number(r.total) })) })),
  };
}

export interface CheckoutQuote {
  planName: string;
  interval: Interval;
  /** The plan's price before GST, then the credit for unused days of the plan it replaces (0 when none), then what is charged. */
  planPrice: number;
  credit: number;
  creditDays: number;
  creditLabel: string | null;
  /** The coupon taken off (after the credit, before GST): its code, and the rupees it took off. 0 and null when none. */
  couponCode: string | null;
  discount: number;
  /** A MONTHLY purchase with a coupon: what the plan renews at (the coupon is the first payment only) and from when. Null otherwise. */
  renewalTotal: number | null;
  renewalFrom: string | null;
  amount: number;
  gstPercent: number;
  gstAmount: number;
  total: number;
  /** Every amount above is in this currency (W9): the business's, or its running subscription's. */
  currency: Currency;
}

/**
 * What a purchase of this plan would cost this business right now. Only an upgrade from a paid, running plan gets a credit: the days still unused on the
 * plan it replaces, valued at what the last payment for it bought, and only for a yearly purchase (a monthly plan is auto-pay at its own price). The same plan again (a renewal), a trial and a plan assigned by hand get none.
 * Checkout works this out again itself and never trusts a number from the caller.
 */
export async function quoteCheckout(input: { businessId: string; productKey: string; planId: string; interval: Interval; couponCode?: string | null }, now: Date = new Date()): Promise<CheckoutQuote> {
  const business = await requireBusiness(input.businessId, input.productKey);
  const { currency, plans } = await sellablePlansFor(business, input.productKey);
  const plan = plans.find((candidate) => candidate.id === input.planId);
  if (!plan) throw new BillingError("That plan is not available.");
  const price = priceFor(plan, input.interval);
  let credit = 0;
  let creditDays = 0;
  let creditLabel: string | null = null;
  const current = await prisma.subscription.findFirst({ where: { businessId: input.businessId, productKey: input.productKey, endDate: null }, include: { plan: { select: { name: true, priceMonthly: true } } } });
  // Only an upgrade (a dearer plan, by monthly price) is credited; buying a cheaper plan outright starts it at its own price. Abroad both prices
  // come from the same currency's list (a current plan not sold in it counts as 0).
  const currentMonthly = currency === "INR" ? Number(current?.plan.priceMonthly ?? 0) : (plans.find((p) => p.id === current?.planId)?.monthly.amount ?? 0);
  const dearer = !!current && plan.monthly.amount > currentMonthly;
  // A monthly plan is auto-pay, which charges the plan's own price (Razorpay knows no credit), so only a yearly purchase takes credit (AJ, 2026-11-14).
  if (input.interval === "ANNUAL" && current && dearer && current.status === "ACTIVE" && current.planId !== input.planId && current.currentPeriodEnd && current.currentPeriodEnd > now) {
    // Renewing early stacks paid periods, so every paid period of the CURRENT subscription that has not run out counts: the rest of the running one and
    // all of the later ones. Payments of earlier subscriptions (even for the same plan) are never counted, hence the start-date floor (a day of slack for auto-pay dates).
    const paid = await prisma.subscriptionPayment.findMany({ where: { businessId: input.businessId, productKey: input.productKey, planId: current.planId, status: "PAID", periodStart: { gte: new Date(current.startDate.getTime() - 86_400_000) }, periodEnd: { gt: now } }, select: { amount: true, periodStart: true, periodEnd: true } });
    const periods = paid.flatMap((p) => (p.periodStart && p.periodEnd ? [{ paidAmount: Number(p.amount), periodStart: p.periodStart, periodEnd: p.periodEnd }] : []));
    if (periods.length > 0) {
      const found = stackedCredit(periods, now);
      credit = Math.min(found.credit, price.amount);
      creditDays = found.daysLeft;
      if (credit > 0) creditLabel = `Credit for ${creditDays} unused ${creditDays === 1 ? "day" : "days"} of ${current.plan.name}`;
    }
  }
  // A coupon takes its discount off what is left after the credit, before GST, so GST is charged on the lower amount. One per order. It is a first-payment offer: on a
  // monthly (auto-pay) plan it is the first month only, and the plan renews at its full price one cycle later.
  let discount = 0;
  let couponCode: string | null = null;
  if (input.couponCode?.trim()) {
    const coupon = await findUsableCoupon({ code: input.couponCode, productKey: input.productKey, businessId: input.businessId, now });
    // A fixed coupon is rupees off, so it never applies to a price in another currency. Percent coupons work everywhere.
    if (currency !== "INR" && coupon.kind !== "PERCENT") throw new BillingError("This coupon works only for payments in rupees.");
    discount = applyCoupon({ kind: coupon.kind, value: Number(coupon.value) }, Math.round((price.amount - credit) * 100) / 100);
    couponCode = coupon.code;
  }
  const net = priceBreakdown(Math.round((price.amount - credit - discount) * 100) / 100, price.gstPercent);
  return { planName: plan.name, interval: input.interval, planPrice: price.amount, credit, creditDays, creditLabel, couponCode, discount, renewalTotal: couponCode && input.interval === "MONTHLY" ? price.total : null, renewalFrom: couponCode && input.interval === "MONTHLY" ? new Date(now.getTime() + INTERVAL_DAYS.MONTHLY * 86_400_000).toISOString() : null, amount: net.amount, gstPercent: net.gstPercent, gstAmount: net.gstAmount, total: net.total, currency };
}

/** Starts a Razorpay Checkout for one period of a plan. A PENDING payment is written first so the webhook can find it. */
export async function startCheckout(input: { businessId: string; productKey: string; planId: string; interval: Interval; buyer: Buyer; couponCode?: string | null }, fetchImpl: typeof fetch = fetch): Promise<OrderCheckoutAnswer> {
  const business = await requireBusiness(input.businessId, input.productKey);
  const creds = platformRazorpay();
  if (!creds) throw new BillingError("Online payment is not switched on yet. Please contact Platterly.");
  // The price is worked out here, from Ops's own records, with any upgrade credit taken off; nothing about money comes from the caller.
  const quote = await quoteCheckout({ businessId: input.businessId, productKey: input.productKey, planId: input.planId, interval: input.interval, couponCode: input.couponCode });
  if (quote.total < 1) throw new BillingError("The credit or coupon covers this plan. Please contact Platterly to switch.");
  const price = { amount: quote.amount, gstPercent: quote.gstPercent, gstAmount: quote.gstAmount, total: quote.total };

  const { razorpayOrderId } = await createRazorpayOrder(creds, { amount: price.total, currency: quote.currency, receipt: `sub-${input.businessId.slice(4, 24)}`, notes: { businessId: input.businessId, productKey: input.productKey, planId: input.planId, interval: input.interval } }, fetchImpl);
  const payment = await prisma.subscriptionPayment.create({
    data: {
      id: `pay_${randomBytes(16).toString("hex")}`,
      businessId: input.businessId,
      productKey: input.productKey,
      planId: input.planId,
      interval: input.interval,
      currency: quote.currency,
      amount: price.amount,
      gstPercent: price.gstPercent,
      gstAmount: price.gstAmount,
      total: price.total,
      creditAmount: quote.credit > 0 ? quote.credit : null,
      couponId: quote.couponCode ? (await prisma.coupon.findUnique({ where: { code: quote.couponCode }, select: { id: true } }))?.id ?? null : null,
      couponDiscount: quote.discount > 0 ? quote.discount : null,
      razorpayOrderId,
      buyer: input.buyer as unknown as Prisma.InputJsonValue,
    },
  });
  await audit({ actorUserId: null, action: "billing.checkout_started", subject: input.businessId, detail: { paymentId: payment.id, productKey: input.productKey, planId: input.planId, interval: input.interval, total: price.total, coupon: quote.couponCode, discount: quote.discount } });
  return { kind: "order", keyId: creds.keyId, razorpayOrderId, amountPaise: Math.round(price.total * 100), businessName: business.name, description: `${quote.planName} plan, ${input.interval === "ANNUAL" ? "1 year" : "30 days"}`, ...(quote.currency === "INR" ? {} : { currency: quote.currency }) };
}

/** Checkout's own signature check, then the same confirmation the webhook does. Only the caller's own payment counts. */
export async function verifyCheckout(input: { businessId: string; productKey: string; razorpayOrderId: string; razorpayPaymentId: string; signature: string }) {
  await requireBusiness(input.businessId, input.productKey);
  const creds = platformRazorpay();
  if (!creds || !verifyCheckoutSignature({ razorpayOrderId: input.razorpayOrderId, razorpayPaymentId: input.razorpayPaymentId, signature: input.signature }, creds.keySecret)) throw new BillingError("We could not verify this payment.");
  const payment = await prisma.subscriptionPayment.findUnique({ where: { razorpayOrderId: input.razorpayOrderId } });
  if (!payment || payment.businessId !== input.businessId || payment.productKey !== input.productKey) throw new BillingError("We could not verify this payment.");
  return confirmPayment(input.razorpayOrderId, input.razorpayPaymentId);
}

type PaymentToSettle = Prisma.SubscriptionPaymentGetPayload<{ include: { plan: true; business: true } }>;

/**
 * W10: a foreign payment's rupee value is what Razorpay settles (`base_amount`), read once it is paid. If Razorpay gives
 * none or does not answer, the payment still stands: Ops is told once, reports count it as ₹0, and staff fetch it again
 * from the payment's page. Never throws.
 */
async function recordInrTotal(payment: { id: string; businessId: string; productKey: string; currency: string; total: Prisma.Decimal }, razorpayPaymentId: string): Promise<number | null> {
  const currency = currencyOf(payment.currency);
  let inrTotal: number | null = null;
  try {
    const creds = platformRazorpay();
    if (creds) inrTotal = inrTotalFor(await fetchRazorpayPayment(creds, razorpayPaymentId), currency, Number(payment.total));
    if (inrTotal !== null) await prisma.subscriptionPayment.updateMany({ where: { id: payment.id, inrTotal: null }, data: { inrTotal } });
  } catch (error) {
    console.error("[billing] could not read the rupee amount of a payment", payment.id, error);
    inrTotal = null;
  }
  if (inrTotal === null) {
    const amount = money(Number(payment.total), currency, moneyFor(currency).locale);
    await notifySafely({ productKey: payment.productKey, businessId: payment.businessId, kind: "payment.inr_missing", severity: "WARNING", title: "A payment has no rupee amount yet", body: `Razorpay gave no rupee amount for the ${amount} payment ${razorpayPaymentId}. The payment stands and the business has its plan. Reports count it as ₹0 until you fetch the amount again on the payment's page.`, link: `/payments/${payment.id}`, dedupeKey: `payment_inr_missing:${payment.id}` });
  }
  return inrTotal;
}

/** Staff ask Razorpay again for a paid foreign payment's rupee amount (W10). Returns it, or null while Razorpay still has none. */
export async function refetchInrTotal(paymentId: string, actorUserId: string | null): Promise<number | null> {
  const payment = await prisma.subscriptionPayment.findUnique({ where: { id: paymentId } });
  if (!payment || payment.status !== "PAID" || payment.currency === "INR" || !payment.razorpayPaymentId) throw new BillingError("This payment has no rupee amount to fetch.");
  if (payment.inrTotal !== null) return Number(payment.inrTotal);
  const inrTotal = await recordInrTotal(payment, payment.razorpayPaymentId);
  await audit({ actorUserId, action: "billing.inr_total_fetched", subject: payment.businessId, detail: { paymentId, inrTotal } });
  return inrTotal;
}
type AutoPayCycle = { razorpaySubscriptionId: string; periodStart: Date; periodEnd: Date };

export async function confirmPayment(razorpayOrderId: string, razorpayPaymentId: string, now: Date = new Date(), capturedPaise?: number) {
  const payment = await prisma.subscriptionPayment.findUnique({ where: { razorpayOrderId }, include: { plan: true, business: true } });
  return payment ? settle(payment, razorpayPaymentId, now, capturedPaise) : null;
}

/**
 * Razorpay says the payment was captured (checkout verification or webhook, whichever comes first). Safe to call twice: only
 * the call that flips PENDING (or FAILED, a retry on the same Razorpay order) to PAID does the work, so one payment is one
 * period and one invoice. The flip, the period and the invoice commit together: if any of it fails, the payment is still
 * unpaid and Razorpay's retry runs it all again. An auto-pay charge takes Razorpay's own dates and renews its own
 * subscription in place.
 */
async function settle(payment: PaymentToSettle, razorpayPaymentId: string, now: Date, capturedPaise?: number, autoPay?: AutoPayCycle) {
  if (payment.status === "PAID") return payment;
  // The webhook says how much Razorpay captured: if that is not the price (with GST) this payment asked for, it is not this payment.
  if (capturedPaise !== undefined && capturedPaise !== Math.round(Number(payment.total) * 100)) {
    console.error("[billing] captured amount does not match", payment.id);
    return null;
  }
  const { businessId, productKey, planId, interval } = payment;
  const seller = await getProfile();
  const stored = (payment.buyer ?? {}) as Partial<Buyer>;
  const buyer = {
    name: stored.name || payment.business.name,
    addressLine1: stored.addressLine1 ?? null,
    addressLine2: stored.addressLine2 ?? null,
    city: stored.city ?? null,
    state: stored.state ?? null,
    postalCode: stored.postalCode ?? null,
    country: stored.country ?? null,
    gstin: stored.gstin ?? null,
  };
  const product = await prisma.product.findUniqueOrThrow({ where: { key: productKey }, select: { invoicePrefix: true } });
  const prefix = product.invoicePrefix ?? seller.invoicePrefix;
  // Abroad (W9) there is no GST: one "Tax (0%)" line, and the export wording as it is today is frozen into the invoice.
  const abroad = payment.currency !== "INR";
  const kind = abroad ? "NONE" : gstKind(seller, buyer);
  const snapshot: InvoiceSnapshot = {
    seller: {
      legalName: seller.legalName,
      addressLine1: seller.addressLine1,
      addressLine2: seller.addressLine2,
      city: seller.city,
      state: seller.state,
      stateCode: seller.stateCode,
      postalCode: seller.postalCode,
      country: seller.country,
      gstin: seller.gstin,
      pan: seller.pan,
      sacCode: seller.sacCode,
      email: seller.email,
      phone: seller.phone,
      website: seller.website,
      note: seller.invoiceNote,
    },
    buyer,
    gst: { kind, lines: gstLines(kind, Number(payment.gstPercent), Number(payment.gstAmount)) },
    highlights: payment.plan.highlights,
    ...(abroad ? { currency: currencyOf(payment.currency), exportNote: seller.exportNote, lutNumber: seller.lutNumber } : {}),
  };

  let invoiceNumber = "";
  let periodEnd = now;
  let replaced: string | null = null;
  const done = await prisma.$transaction(async (tx) => {
    // A rupee payment's rupee value is its total (W10); abroad it comes from Razorpay's settlement (W10 Task 7).
    const claimed = await tx.subscriptionPayment.updateMany({ where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "PAID", razorpayPaymentId, paidAt: now, ...(payment.currency === "INR" ? { inrTotal: payment.total } : {}) } });
    if (claimed.count === 0) return false;
    // The details used at this checkout become the product's billing profile when it has none (only a confirmed payment gets here, never an abandoned attempt).
    await createProfileFromPayment(businessId, productKey, buyer, tx);
    // One payment at a time per business: two early renewals confirmed together each add their own period.
    await tx.$queryRaw`SELECT id FROM business WHERE id = ${businessId} FOR UPDATE`;
    const previous = await tx.subscription.findFirst({ where: { businessId, productKey, endDate: null } });
    // An auto-pay charge on the subscription it already belongs to renews it in place, with Razorpay's dates; a one-time payment
    // renewing early adds on top of what is left; anything else (first payment, new plan, a lapsed business) starts today.
    const renewing = autoPay ? previous?.razorpaySubscriptionId === autoPay.razorpaySubscriptionId : !!previous && previous.status === "ACTIVE" && previous.planId === planId && !!previous.currentPeriodEnd && previous.currentPeriodEnd > now;
    const periodStart = autoPay ? autoPay.periodStart : renewing ? previous!.currentPeriodEnd! : now;
    periodEnd = autoPay ? autoPay.periodEnd : periodEndFrom(periodStart, interval);
    // Another auto-pay this payment replaces (an upgrade, setting up again, or a yearly payment) stops once this one has gone through.
    if (previous?.razorpaySubscriptionId && previous.razorpaySubscriptionId !== autoPay?.razorpaySubscriptionId) replaced = previous.razorpaySubscriptionId;
    const autoPayFields = autoPay ? { razorpaySubscriptionId: autoPay.razorpaySubscriptionId, autoPay: "ACTIVE" as const } : { razorpaySubscriptionId: null, autoPay: null };
    // The number is taken here, with the payment's own update, so a failure leaves no gap in the product's numbering.
    invoiceNumber = formatInvoiceNumber(prefix, buyer.name, now, await nextInvoiceNumber(tx, productKey));
    // An upgrade credit is part of the frozen invoice: the full plan price, the credit and what was charged.
    if (payment.creditAmount && Number(payment.creditAmount) > 0) {
      const previousPlan = previous ? await tx.plan.findUnique({ where: { id: previous.planId }, select: { name: true } }) : null;
      snapshot.credit = { planPrice: Math.round((Number(payment.amount) + Number(payment.creditAmount)) * 100) / 100, amount: Number(payment.creditAmount), label: previousPlan ? `Credit for unused days of ${previousPlan.name}` : "Credit for unused days of your previous plan" };
    }
    if (renewing) {
      await tx.subscription.update({ where: { id: previous!.id }, data: { status: "ACTIVE", currentPeriodEnd: periodEnd, billingInterval: interval, pendingPlanId: null, pendingInterval: null, cancelledAt: null, ...autoPayFields } });
    } else {
      await tx.subscription.updateMany({ where: { businessId, productKey, endDate: null }, data: { status: "CANCELLED", endDate: now } });
      await tx.subscription.create({ data: { id: newSubscriptionId(), businessId, productKey, planId, status: "ACTIVE", startDate: now, billingInterval: interval, currentPeriodEnd: periodEnd, ...autoPayFields } });
    }
    await tx.subscriptionPayment.update({ where: { id: payment.id }, data: { invoiceNumber, periodStart, periodEnd, invoiceSnapshot: snapshot as unknown as Prisma.InputJsonObject } });
    return true;
  });
  if (!done) return prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
  if (replaced) await stopAutoPay({ businessId, productKey, razorpaySubscriptionId: replaced }, false);
  await audit({ actorUserId: null, action: "billing.payment_confirmed", subject: businessId, detail: { paymentId: payment.id, productKey, total: Number(payment.total), interval, invoiceNumber, periodEnd: periodEnd.toISOString() } });
  if (abroad) await recordInrTotal(payment, razorpayPaymentId);
  // The product learns the new state through a fresh snapshot. A problem delivering it never undoes a payment.
  try {
    await issueSnapshot(businessId, productKey, now);
  } catch (error) {
    console.error("[billing] could not issue a snapshot after payment", payment.id, error);
  }
  await notifySafely({ productKey, businessId, kind: "payment.received", title: "Payment received", body: `${payment.plan.name}: ${describeAmount(Number(payment.total), currencyOf(payment.currency), payment.business.countryCode)} (invoice ${invoiceNumber}).`, link: `/payments/${payment.id}`, dedupeKey: `payment_received:${payment.id}`, emailStaff: true });
  await tellOwner({
    businessId,
    productKey,
    template: "payment_received",
    variables: { planName: payment.plan.name, amount: Number(payment.total), invoiceNumber, validUntil: new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(periodEnd), ...(abroad ? { currency: payment.currency } : {}) },
    dedupeKey: `payment_received:${payment.id}`,
  });
  return prisma.subscriptionPayment.findUniqueOrThrow({ where: { id: payment.id } });
}

export async function failPayment(razorpayOrderId: string) {
  const payment = await prisma.subscriptionPayment.findUnique({ where: { razorpayOrderId }, include: { plan: { select: { name: true } } } });
  if (!payment) return;
  const failed = await prisma.subscriptionPayment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED" } });
  // Only the call that flips PENDING to FAILED tells the owner, so a repeated webhook sends one email.
  if (failed.count > 0) await notifySafely({ productKey: payment.productKey, businessId: payment.businessId, kind: "payment.failed", severity: "WARNING", title: "A payment failed", body: `A ${payment.plan.name} payment did not go through. The business has been told.`, link: `/payments/${payment.id}`, dedupeKey: `payment_failed:${payment.id}` });
  if (failed.count > 0) await tellOwner({ businessId: payment.businessId, productKey: payment.productKey, template: "payment_failed", variables: { planName: payment.plan.name }, dedupeKey: `payment_failed:${payment.id}` });
}

/**
 * Stops a Razorpay auto-pay (now, or at the end of the cycle for a downgrade). Never throws: a payment or a lock must not be undone
 * because Razorpay was briefly unreachable. Instead staff are told at once, because a subscription left running could charge again.
 */
export async function stopAutoPay(sub: { businessId: string; productKey: string; razorpaySubscriptionId: string }, atCycleEnd: boolean) {
  const creds = platformRazorpay();
  try {
    if (!creds) throw new Error("Razorpay keys are not set");
    await cancelRazorpaySubscription(creds, sub.razorpaySubscriptionId, atCycleEnd);
  } catch (error) {
    console.error("[billing] could not stop auto-pay", sub.razorpaySubscriptionId, error);
    await notifySafely({ productKey: sub.productKey, businessId: sub.businessId, kind: "autopay.stop_failed", severity: "WARNING", title: "Auto-pay could not be stopped", body: `Razorpay subscription ${sub.razorpaySubscriptionId} may still charge. Cancel it in the Razorpay dashboard.`, link: `/businesses/${sub.businessId}`, dedupeKey: `autopay_stop_failed:${sub.razorpaySubscriptionId}` });
  }
}

/** The Razorpay plan for this plan at its current monthly price (with tax) in the offer's currency, made the first time it is sold. */
export async function razorpayPlanFor(creds: PlatformRazorpay, plan: PlanOffer, fetchImpl: typeof fetch) {
  const currency = plan.monthly.currency ?? "INR";
  const key = { planId: plan.id, currency, amountPaise: Math.round(plan.monthly.total * 100) };
  const found = await prisma.razorpayPlan.findUnique({ where: { planId_currency_amountPaise: key } });
  if (found) return found.razorpayPlanId;
  const { id } = await createRazorpayPlan(creds, { name: `${plan.name} (every 30 days)`, amountPaise: key.amountPaise, ...(currency === "INR" ? {} : { currency }) }, fetchImpl);
  // Two first checkouts at once may each make one; the first saved wins and the other Razorpay plan is never used.
  return (await prisma.razorpayPlan.upsert({ where: { planId_currency_amountPaise: key }, create: { ...key, razorpayPlanId: id }, update: {} })).razorpayPlanId;
}

/**
 * Every failed or abandoned checkout leaves a `created` subscription on Razorpay. Each new checkout cancels the one before it, so
 * only the latest can still be open. One Razorpay has already taken the mandate for is left alone: its charge is on the way.
 */
async function dropUnpaidSetup(creds: PlatformRazorpay, businessId: string, productKey: string, keep: string | null, fetchImpl: typeof fetch) {
  const last = await prisma.subscriptionPayment.findFirst({ where: { businessId, productKey, razorpaySubscriptionId: { not: null } }, orderBy: { createdAt: "desc" } });
  const id = last?.razorpaySubscriptionId;
  if (!id || last.status === "PAID" || id === keep) return;
  // A `created` subscription never charges by itself, so if Razorpay can't be asked now it is only left behind, not a risk.
  const status = await fetchRazorpaySubscription(creds, id, fetchImpl).then((sub) => sub.status, (error) => (console.error("[billing] could not check an unpaid auto-pay", id, error), null));
  if (status !== "created") return;
  await stopAutoPay({ businessId, productKey, razorpaySubscriptionId: id }, false);
  await prisma.subscriptionPayment.updateMany({ where: { razorpaySubscriptionId: id, status: "PENDING" }, data: { status: "FAILED", failureReason: "not_finished" } });
}

/** Monthly checkout: a Razorpay subscription (auto-pay). A PENDING payment is written first so the first charge can find it. */
export async function startAutoPayCheckout(input: { businessId: string; productKey: string; planId: string; buyer: Buyer; couponCode?: string | null }, fetchImpl: typeof fetch = fetch): Promise<AutoPayCheckoutAnswer> {
  const business = await requireBusiness(input.businessId, input.productKey);
  const creds = platformRazorpay();
  if (!creds) throw new BillingError("Online payment is not switched on yet. Please contact Platterly.");
  // Renewals reach ops only by webhook: without its secret every renewal would be lost, so auto-pay is not offered.
  if (!creds.webhookSecret) throw new BillingError("Auto-pay is not switched on yet. Please contact Platterly.");
  const { currency, plans } = await sellablePlansFor(business, input.productKey);
  const plan = plans.find((candidate) => candidate.id === input.planId);
  if (!plan) throw new BillingError("That plan is not available.");
  const current = await prisma.subscription.findFirst({ where: { businessId: input.businessId, productKey: input.productKey, endDate: null } });
  // Locked (paid days and grace over) means the auto-pay is dead even if Razorpay's stop event never came (#170); the first new charge cancels it.
  // Until then it may still renew, so a second one would charge twice.
  const locked = !!current?.currentPeriodEnd && Date.now() >= current.currentPeriodEnd.getTime() + PAID_GRACE_DAYS * 86_400_000;
  if (!locked && current?.planId === plan.id && (current.autoPay === "ACTIVE" || current.autoPay === "PAUSED")) throw new BillingError("Auto-pay is already on for this plan.");
  // A coupon is checked (and priced) before anything is made at Razorpay, so a refused code starts nothing.
  const discounted = input.couponCode?.trim() ? await quoteCheckout({ businessId: input.businessId, productKey: input.productKey, planId: input.planId, interval: "MONTHLY", couponCode: input.couponCode }) : null;
  if (discounted && discounted.total < 1) throw new BillingError("The credit or coupon covers this plan. Please contact Platterly to switch.");
  await dropUnpaidSetup(creds, input.businessId, input.productKey, current?.razorpaySubscriptionId ?? null, fetchImpl);
  const razorpayPlanId = await razorpayPlanFor(creds, plan, fetchImpl);
  // With the business's Razorpay customer, the card the owner pays with is saved at Razorpay and can be listed as a payment method.
  const customerId = await ensureRazorpayCustomer(input.businessId, creds, fetchImpl);
  // With a coupon the subscription starts one cycle later and the discounted first month is an add-on, which Razorpay charges when the owner authorises (a subscription's
  // own amount cannot be lowered for one cycle). The plan at Razorpay keeps its full price, so the renewal from the start date charges that.
  const startAt = discounted ? Math.floor(Date.now() / 1000) + INTERVAL_DAYS.MONTHLY * 86_400 : undefined;
  const addons = discounted ? [{ name: `${plan.name} first month (coupon ${discounted.couponCode})`, amountPaise: Math.round(discounted.total * 100) }] : undefined;
  const sub = await createRazorpaySubscription(creds, { razorpayPlanId, customerId, startAt, addons, notes: { businessId: input.businessId, productKey: input.productKey, planId: plan.id }, ...(currency === "INR" ? {} : { currency }) }, fetchImpl);
  const price = discounted ? { amount: discounted.amount, gstPercent: discounted.gstPercent, gstAmount: discounted.gstAmount, total: discounted.total } : plan.monthly;
  const couponId = discounted?.couponCode ? (await prisma.coupon.findUnique({ where: { code: discounted.couponCode }, select: { id: true } }))?.id ?? null : null;
  const payment = await prisma.subscriptionPayment.create({
    data: { id: `pay_${randomBytes(16).toString("hex")}`, businessId: input.businessId, productKey: input.productKey, planId: plan.id, interval: "MONTHLY", currency, amount: price.amount, gstPercent: price.gstPercent, gstAmount: price.gstAmount, total: price.total, razorpaySubscriptionId: sub.id, buyer: input.buyer as unknown as Prisma.InputJsonValue, ...(discounted && couponId ? { couponId, couponDiscount: discounted.discount } : {}) },
  });
  await audit({ actorUserId: null, action: "billing.autopay_started", subject: input.businessId, detail: { paymentId: payment.id, productKey: input.productKey, planId: plan.id, razorpaySubscriptionId: sub.id } });
  const amount = describeAmount(discounted ? plan.monthly.total : price.total, currency, business.countryCode);
  const description = discounted ? `${plan.name} plan, ${describeAmount(price.total, currency, business.countryCode)} now (coupon ${discounted.couponCode}), then ${amount} every 30 days (auto-pay)` : `${plan.name} plan, ${amount} every 30 days (auto-pay)`;
  return { kind: "subscription", keyId: creds.keyId, razorpaySubscriptionId: sub.id, amountPaise: Math.round(price.total * 100), businessName: business.name, description, ...(currency === "INR" ? {} : { currency }) };
}

/** Checkout's own signature check for auto-pay, then the first charge. */
export async function verifyAutoPayCheckout(input: { businessId: string; productKey: string; razorpaySubscriptionId: string; razorpayPaymentId: string; signature: string }, fetchImpl: typeof fetch = fetch) {
  await requireBusiness(input.businessId, input.productKey);
  const creds = platformRazorpay();
  if (!creds || !verifySubscriptionSignature(input, creds.keySecret)) throw new BillingError("We could not verify this payment.");
  const payment = await prisma.subscriptionPayment.findFirst({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId }, orderBy: { createdAt: "asc" } });
  if (!payment || payment.businessId !== input.businessId || payment.productKey !== input.productKey) throw new BillingError("We could not verify this payment.");
  const sub = await fetchRazorpaySubscription(creds, input.razorpaySubscriptionId, fetchImpl);
  // Still "created": the mandate never went through, although the window signed a ₹0 payment ("Payment successful but
  // e-Mandate failed" in test mode, 2026-10-23). No charge will come, so it is a setup not finished.
  if (sub.status === "created") return failAutoPayCheckout({ businessId: input.businessId, productKey: input.productKey, razorpaySubscriptionId: sub.id, reason: "not_finished", detail: "Razorpay: the mandate was not authorised." });
  // A coupon's discounted first month is an add-on on a subscription that starts one cycle later: there is no cycle yet, and the add-on's invoice is the charge.
  if (payment.couponId && sub.start_at && (!sub.current_start || !sub.current_end)) {
    const chargeId = await fetchPaidChargeId(creds, sub.id, fetchImpl);
    return chargeId ? (await chargeFirstMonth({ razorpaySubscriptionId: sub.id, razorpayPaymentId: chargeId, startAt: new Date(sub.start_at * 1000) })) ?? payment : payment;
  }
  // Razorpay charges at once, so a paid setup has its cycle; without one, the webhook's first charge settles the payment.
  if (!sub.current_start || !sub.current_end) return payment;
  // Recorded under the invoice's payment, the one subscription.charged names too, so the webhook finds it and adds no second
  // invoice. The window's own payment can be the ₹0 mandate (e-mandate, seen in test mode 2026-10-23).
  const chargeId = await fetchPaidChargeId(creds, sub.id, fetchImpl);
  if (!chargeId) return payment;
  return chargeAutoPay({ razorpaySubscriptionId: sub.id, razorpayPaymentId: chargeId, periodStart: new Date(sub.current_start * 1000), periodEnd: new Date(sub.current_end * 1000) });
}

/**
 * The product's checkout window reports an auto-pay setup that was declined or not finished: Razorpay's webhook names no
 * subscription for the first and sends nothing for the second. Only the record changes: no period, no invoice, same access.
 */
export async function failAutoPayCheckout(input: { businessId: string; productKey: string; razorpaySubscriptionId: string; reason: AutoPayFailure; detail?: string | null }) {
  await requireBusiness(input.businessId, input.productKey);
  const where = { businessId: input.businessId, productKey: input.productKey, razorpaySubscriptionId: input.razorpaySubscriptionId };
  const failed = await prisma.subscriptionPayment.updateMany({ where: { ...where, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED", failureReason: input.reason } });
  // Kept in the payment log either way: a report that matched nothing is kept with that error.
  await recordRazorpayEvent({ source: "product", type: "setup.failed", payload: { reason: input.reason, detail: input.detail ?? null }, businessId: input.businessId, razorpaySubscriptionId: input.razorpaySubscriptionId, ...(failed.count > 0 ? { processedAt: new Date() } : { error: "No unpaid auto-pay setup matched." }) });
  if (failed.count === 0) return null;
  await audit({ actorUserId: null, action: "billing.autopay_setup_failed", subject: input.businessId, detail: { productKey: input.productKey, razorpaySubscriptionId: input.razorpaySubscriptionId, reason: input.reason, detail: input.detail ?? null } });
  return prisma.subscriptionPayment.findFirst({ where, orderBy: { createdAt: "asc" } });
}

/**
 * One auto-pay charge: the first from checkout verification, every one from Razorpay's `subscription.charged` webhook. The
 * unique Razorpay payment id makes it safe to call twice: one charge is one payment, one period and one invoice.
 */
/**
 * A coupon's discounted first month was paid (the add-on's invoice on a subscription that starts one cycle later). The payment written at checkout is settled for the
 * days up to the start date, with auto-pay on, so the renewal from that date (Razorpay's own cycle) renews this subscription in place. Safe to call twice.
 */
export async function chargeFirstMonth(input: { razorpaySubscriptionId: string; razorpayPaymentId: string; startAt: Date; capturedPaise?: number }, now: Date = new Date()) {
  const include = { plan: true, business: true } as const;
  const already = await prisma.subscriptionPayment.findUnique({ where: { razorpayPaymentId: input.razorpayPaymentId } });
  if (already) return already;
  const payment = await prisma.subscriptionPayment.findFirst({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId, couponId: { not: null }, status: { in: ["PENDING", "FAILED"] } }, orderBy: { createdAt: "asc" }, include });
  if (!payment) return null;
  return settle(payment, input.razorpayPaymentId, now, input.capturedPaise, { razorpaySubscriptionId: input.razorpaySubscriptionId, periodStart: now, periodEnd: input.startAt });
}

/** Razorpay's invoice.paid for a subscription: only a coupon's discounted first month waits on it (every other charge arrives as subscription.charged). */
export async function firstMonthInvoicePaid(input: { razorpaySubscriptionId: string; razorpayPaymentId: string; paidPaise?: number }, fetchImpl: typeof fetch = fetch, now: Date = new Date()) {
  const payment = await prisma.subscriptionPayment.findFirst({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId, couponId: { not: null }, status: { in: ["PENDING", "FAILED"] } }, orderBy: { createdAt: "asc" } });
  if (!payment) return null;
  if (input.paidPaise !== undefined && input.paidPaise !== Math.round(Number(payment.total) * 100)) {
    console.error("[billing] first-month amount does not match", payment.id);
    return null;
  }
  const creds = platformRazorpay();
  if (!creds) return null;
  const sub = await fetchRazorpaySubscription(creds, input.razorpaySubscriptionId, fetchImpl);
  if (!sub.start_at) return null;
  return chargeFirstMonth({ razorpaySubscriptionId: input.razorpaySubscriptionId, razorpayPaymentId: input.razorpayPaymentId, startAt: new Date(sub.start_at * 1000) }, now);
}

/**
 * A charge in another currency than the subscription's (a Razorpay plan made before W9, or a wrong plan) is not this
 * subscription's payment: nothing is written as paid, access is unchanged, the payment log keeps the refusal and Ops is told once per charge.
 */
async function wrongCurrency(input: { razorpaySubscriptionId: string; razorpayPaymentId: string; currency?: string }, expected: { businessId: string; productKey: string; currency: string }) {
  if (!input.currency || input.currency === expected.currency) return false;
  const { businessId, productKey } = expected;
  await recordRazorpayEvent({ source: "webhook", type: "subscription.charged.refused", payload: { reason: "currency_mismatch", expected: expected.currency, charged: input.currency }, businessId, razorpaySubscriptionId: input.razorpaySubscriptionId, razorpayPaymentId: input.razorpayPaymentId, error: "currency_mismatch" });
  await notifySafely({ productKey, businessId, kind: "autopay.currency_mismatch", severity: "WARNING", title: "An auto-pay charge came in the wrong currency", body: `Razorpay charged in ${input.currency} on a ${expected.currency} subscription (payment ${input.razorpayPaymentId}). Nothing was recorded as paid and access is unchanged: check the charge in Razorpay and refund it.`, link: `/businesses/${businessId}?tab=subscription`, dedupeKey: `autopay_currency_mismatch:${input.razorpayPaymentId}`, emailStaff: true });
  return true;
}

export async function chargeAutoPay(input: AutoPayCycle & { razorpayPaymentId: string; capturedPaise?: number; currency?: string }, now: Date = new Date()) {
  const include = { plan: true, business: true } as const;
  const already = await prisma.subscriptionPayment.findUnique({ where: { razorpayPaymentId: input.razorpayPaymentId } });
  if (already) return already;
  // The first charge settles the payment written at checkout; each later one is a new payment for the same plan, price and buyer.
  let payment = await prisma.subscriptionPayment.findFirst({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId, status: { in: ["PENDING", "FAILED"] } }, orderBy: { createdAt: "asc" }, include });
  if (!payment) {
    let last = await prisma.subscriptionPayment.findFirst({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId, status: "PAID" }, orderBy: { paidAt: "desc" } });
    // A subscription the owner switched to (a new primary payment method) has no payment of its own yet: the business's current subscription row names it,
    // and the template is that business's and product's last paid payment.
    if (!last) {
      const switched = await prisma.subscription.findUnique({ where: { razorpaySubscriptionId: input.razorpaySubscriptionId } });
      if (switched && !switched.endDate) last = await prisma.subscriptionPayment.findFirst({ where: { businessId: switched.businessId, productKey: switched.productKey, status: "PAID" }, orderBy: { paidAt: "desc" } });
    }
    if (!last) return null;
    if (await wrongCurrency(input, last)) return null;
    // A renewal uses the product's current saved billing profile (so an edit in the Account or the product reaches the next invoice), else the previous payment's.
    const renewalBuyer = (await getProductBuyer(last.businessId, last.productKey)) ?? last.buyer;
    // ponytail: two deliveries of one charge at the same moment can each write a row here; the second fails on the unique payment id
    // (Razorpay retries and finds the first) and leaves one stray PENDING row. Harmless; tidy it up if it ever shows in Ops.
    // A coupon is for the first payment only: a renewal after a discounted first month charges the full price, so the discount is added back before GST.
    const full = last.couponId && last.couponDiscount ? priceBreakdown(Math.round((Number(last.amount) + Number(last.couponDiscount)) * 100) / 100, Number(last.gstPercent)) : null;
    payment = await prisma.subscriptionPayment.create({
      data: { id: `pay_${randomBytes(16).toString("hex")}`, businessId: last.businessId, productKey: last.productKey, planId: last.planId, interval: "MONTHLY", currency: last.currency, amount: full ? full.amount : last.amount, gstPercent: last.gstPercent, gstAmount: full ? full.gstAmount : last.gstAmount, total: full ? full.total : last.total, razorpaySubscriptionId: input.razorpaySubscriptionId, ...(renewalBuyer ? { buyer: renewalBuyer as Prisma.InputJsonValue } : {}) },
      include,
    });
  } else if (await wrongCurrency(input, payment)) return null;
  return settle(payment, input.razorpayPaymentId, now, input.capturedPaise, { razorpaySubscriptionId: input.razorpaySubscriptionId, periodStart: input.periodStart, periodEnd: input.periodEnd });
}

const FROM_RAZORPAY: Record<string, AutoPayStatus> = { active: "ACTIVE", pending: "PENDING", halted: "HALTED", paused: "PAUSED", cancelled: "CANCELLED", completed: "CANCELLED", expired: "CANCELLED" };

type CurrentWithPlan = { id: string; businessId: string; productKey: string; autoPay: AutoPayStatus | null; currentPeriodEnd: Date | null; pendingPlanId: string | null; plan: { name: string } };

/** Records Razorpay's new auto-pay state and tells the owner once per change (the period is in the key, so a new month can tell again). */
export async function setAutoPay(current: CurrentWithPlan, status: AutoPayStatus) {
  if (current.autoPay === status) return;
  await prisma.subscription.update({ where: { id: current.id }, data: { autoPay: status } });
  const pending = status === "CANCELLED" && current.pendingPlanId ? await prisma.plan.findUnique({ where: { id: current.pendingPlanId }, select: { name: true } }) : null;
  const template = { PENDING: "autopay_failed", HALTED: "autopay_stopped", PAUSED: "autopay_paused", ACTIVE: current.autoPay === "PAUSED" ? "autopay_resumed" : null, CANCELLED: pending ? "downgrade_approval" : null }[status];
  if (!template) return;
  await tellOwner({ businessId: current.businessId, productKey: current.productKey, template, variables: { planName: current.plan.name, ...(pending ? { newPlanName: pending.name } : {}) }, dedupeKey: `${template}:${current.id}:${current.currentPeriodEnd?.getTime() ?? 0}` });
}

/** Razorpay's `subscription.*` webhooks. A charge is a payment; anything else only updates the auto-pay state of a current subscription. */
export async function autoPayEvent(event: string, sub: RazorpaySubscription, payment?: { id?: string; amount?: number; currency?: string }, now: Date = new Date()) {
  if (event === "subscription.charged") {
    if (payment?.id && sub.current_start && sub.current_end) await chargeAutoPay({ razorpaySubscriptionId: sub.id, razorpayPaymentId: payment.id, periodStart: new Date(sub.current_start * 1000), periodEnd: new Date(sub.current_end * 1000), capturedPaise: payment.amount, currency: payment.currency }, now);
    return;
  }
  const status = FROM_RAZORPAY[sub.status];
  const current = status ? await prisma.subscription.findUnique({ where: { razorpaySubscriptionId: sub.id }, include: { plan: { select: { name: true } } } }) : null;
  if (status && current && !current.endDate) await setAutoPay(current, status);
}

async function currentAutoPay(businessId: string, productKey: string) {
  await requireBusiness(businessId, productKey);
  const current = await prisma.subscription.findFirst({ where: { businessId, productKey, endDate: null }, include: { plan: { select: { name: true } } } });
  const creds = platformRazorpay();
  if (!current?.razorpaySubscriptionId || !creds) throw new BillingError("There is no auto-pay to change.");
  return { current, creds, id: current.razorpaySubscriptionId };
}

/** "Pause subscription": no more charges; the paid days run out as usual, then the 7-day grace and the lock. */
export async function pauseAutoPay(businessId: string, productKey: string, fetchImpl: typeof fetch = fetch) {
  const { current, creds, id } = await currentAutoPay(businessId, productKey);
  if (current.autoPay !== "ACTIVE") throw new BillingError("Auto-pay is not on.");
  await pauseRazorpaySubscription(creds, id, fetchImpl);
  await setAutoPay(current, "PAUSED");
  await audit({ actorUserId: null, action: "billing.autopay_paused", subject: businessId, detail: { productKey, razorpaySubscriptionId: id } });
  await notifySafely({ productKey, businessId, kind: "autopay.paused", title: "A business paused its subscription", body: `${current.plan.name}: auto-pay was paused. Access runs until the paid days end.`, link: `/businesses/${businessId}`, emailStaff: true });
}

/**
 * "Cancel subscription": Razorpay stops charging now and the auto-pay cannot be resumed (the kitchen sets it up again from the plans page).
 * The paid days keep working, then the 7-day grace and the lock, exactly as after a pause. Unlike staff's own stop, a Razorpay failure is
 * raised so the kitchen is told and can try again; nothing changes here until Razorpay has stopped it.
 */
export async function cancelAutoPay(businessId: string, productKey: string, fetchImpl: typeof fetch = fetch) {
  const { current, creds, id } = await currentAutoPay(businessId, productKey);
  if (current.autoPay !== "ACTIVE" && current.autoPay !== "PAUSED") throw new BillingError("Auto-pay is not on.");
  if (current.pendingPlanId) throw new BillingError("A lower plan is already waiting, so auto-pay stops at the end of this cycle.");
  await cancelRazorpaySubscription(creds, id, false, fetchImpl);
  await setAutoPay(current, "CANCELLED");
  await audit({ actorUserId: null, action: "billing.autopay_cancelled", subject: businessId, detail: { productKey, razorpaySubscriptionId: id } });
  await notifySafely({ productKey, businessId, kind: "autopay.cancelled", title: "A business cancelled its subscription", body: `${current.plan.name}: auto-pay was cancelled. Access runs until the paid days end.`, link: `/businesses/${businessId}`, dedupeKey: `autopay_cancelled:${current.id}:${current.currentPeriodEnd?.getTime() ?? 0}`, emailStaff: true });
}

/** "Resume": the next charge is on the usual date. Razorpay's resume after the paid days ended is untested, so that is refused. */
export async function resumeAutoPay(businessId: string, productKey: string, fetchImpl: typeof fetch = fetch) {
  const { current, creds, id } = await currentAutoPay(businessId, productKey);
  if (current.currentPeriodEnd && current.currentPeriodEnd <= new Date()) throw new BillingError("Your paid days have ended. Set up auto-pay again from the plans page to carry on.");
  if (current.autoPay !== "PAUSED") throw new BillingError("Auto-pay is not paused.");
  await resumeRazorpaySubscription(creds, id, fetchImpl);
  await setAutoPay(current, "ACTIVE");
  await audit({ actorUserId: null, action: "billing.autopay_resumed", subject: businessId, detail: { productKey, razorpaySubscriptionId: id } });
}

/** A lower plan chosen mid-period starts at the next payment, never now. */
export async function scheduleDowngrade(input: { businessId: string; productKey: string; planId: string; interval: Interval }) {
  const business = await requireBusiness(input.businessId, input.productKey);
  const [current, { plans }] = await Promise.all([prisma.subscription.findFirst({ where: { businessId: input.businessId, productKey: input.productKey, endDate: null } }), sellablePlansFor(business, input.productKey)]);
  const target = plans.find((plan) => plan.id === input.planId);
  if (!current || current.status !== "ACTIVE") throw new BillingError("There is no paid plan to change.");
  if (!target) throw new BillingError("That plan is not available.");
  priceFor(target, input.interval);
  // Auto-pay for the current plan stops when its paid days end; the owner then approves auto-pay for the lower plan (emailed).
  // Already scheduled by an earlier downgrade: Razorpay has the cancel, so only the plan changes.
  if (current.razorpaySubscriptionId && current.autoPay === "ACTIVE" && !current.pendingPlanId) {
    const creds = platformRazorpay();
    if (!creds) throw new BillingError("Online payment is not switched on yet. Please contact Platterly.");
    await cancelRazorpaySubscription(creds, current.razorpaySubscriptionId, true);
  }
  await prisma.subscription.update({ where: { id: current.id }, data: { pendingPlanId: input.planId, pendingInterval: input.interval } });
  await audit({ actorUserId: null, action: "billing.downgrade_scheduled", subject: input.businessId, detail: { productKey: input.productKey, planId: input.planId, interval: input.interval } });
}

export async function cancelScheduledDowngrade(businessId: string, productKey: string) {
  await requireBusiness(businessId, productKey);
  const current = await prisma.subscription.findFirst({ where: { businessId, productKey, endDate: null } });
  if (!current?.pendingPlanId) return;
  if (current.razorpaySubscriptionId && current.autoPay === "ACTIVE") throw new BillingError("Auto-pay for your current plan already stops at the end of this period, so this change can't be undone. When the period ends, choose any plan to set up auto-pay again.");
  await prisma.subscription.update({ where: { id: current.id }, data: { pendingPlanId: null, pendingInterval: null } });
  await audit({ actorUserId: null, action: "billing.downgrade_cancelled", subject: businessId, detail: { productKey } });
}

/**
 * Stop renewing. The paid days run out as usual (the grace after them too); what stops is the nagging: no renewal reminders or grace notices, because the
 * owner has said they are leaving. An auto-pay still running stops at the end of the paid period. Nothing is refunded. Reactivating, or paying again, undoes it.
 */
export async function cancelSubscription(businessId: string, productKey: string, now: Date = new Date()) {
  await requireBusiness(businessId, productKey);
  const current = await prisma.subscription.findFirst({ where: { businessId, productKey, endDate: null } });
  if (!current || current.status !== "ACTIVE") throw new BillingError("There is no paid plan to cancel.");
  if (current.cancelledAt) return;
  if (current.razorpaySubscriptionId && current.autoPay && current.autoPay !== "CANCELLED") await stopAutoPay({ businessId, productKey, razorpaySubscriptionId: current.razorpaySubscriptionId }, true);
  await prisma.subscription.update({ where: { id: current.id }, data: { cancelledAt: now, pendingPlanId: null, pendingInterval: null } });
  await audit({ actorUserId: null, action: "billing.subscription_cancelled", subject: businessId, detail: { productKey, planId: current.planId, periodEnd: current.currentPeriodEnd?.toISOString() ?? null } });
}

/** Takes the cancel back while the paid period still runs. Once it has ended, the business simply buys again. */
export async function reactivateSubscription(businessId: string, productKey: string, now: Date = new Date()) {
  await requireBusiness(businessId, productKey);
  const current = await prisma.subscription.findFirst({ where: { businessId, productKey, endDate: null } });
  if (!current || current.status !== "ACTIVE" || !current.cancelledAt) throw new BillingError("There is no cancelled plan to reactivate.");
  if (!current.currentPeriodEnd || current.currentPeriodEnd <= now) throw new BillingError("This plan has already ended. Choose a plan to start again.");
  await prisma.subscription.update({ where: { id: current.id }, data: { cancelledAt: null } });
  await audit({ actorUserId: null, action: "billing.subscription_reactivated", subject: businessId, detail: { productKey, planId: current.planId } });
}

/** The frozen invoice for one paid payment, so the product can print it with its own design. */
export async function getInvoice(businessId: string, productKey: string, paymentId: string) {
  await requireBusiness(businessId, productKey);
  const payment = await prisma.subscriptionPayment.findFirst({ where: { id: paymentId, businessId, productKey, status: "PAID" }, include: { plan: { select: { name: true } } } });
  if (!payment || !payment.invoiceNumber || !payment.invoiceSnapshot) throw new BillingError("unknown_invoice");
  return {
    paymentId: payment.id,
    invoiceNumber: payment.invoiceNumber,
    planName: payment.plan.name,
    interval: payment.interval,
    amount: Number(payment.amount),
    gstPercent: Number(payment.gstPercent),
    gstAmount: Number(payment.gstAmount),
    total: Number(payment.total),
    paidAt: iso(payment.paidAt),
    periodStart: iso(payment.periodStart),
    periodEnd: iso(payment.periodEnd),
    razorpayPaymentId: payment.razorpayPaymentId,
    snapshot: payment.invoiceSnapshot as unknown as InvoiceSnapshot,
  };
}

/** One paid invoice as a PDF (signed JSON with the file as base64) for a product's read-only Subscription page; scoped to the business and product. */
export async function getInvoicePdf(businessId: string, productKey: string, paymentId: string) {
  await requireBusiness(businessId, productKey);
  const found = await renderPaymentInvoice(paymentId, { businessId, productKey });
  if (!found) throw new BillingError("unknown_invoice");
  return { fileName: found.fileName, pdfBase64: Buffer.from(found.bytes).toString("base64") };
}
