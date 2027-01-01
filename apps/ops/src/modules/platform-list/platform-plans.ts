import "server-only";
import { CONTRACT_VERSION, FOREIGN_PLAN_CURRENCIES, currencyOf, isId, isProductKey, requestTarget, signedHeaders, verifyRequest, type PlanOffer, type PlanPriceAbroad, type PlatformBusinessBilling, type PlatformPlanCatalogue } from "@platterly/contract";
import { prisma } from "@/lib/db";
import { getBillingView, listSellablePlans } from "@/modules/billing/billing";
import { renderCreditNote, renderPaymentInvoice } from "@/modules/billing/invoice-pdf";
import { readerSecrets } from "./platform-list";

/**
 * The plans on sale for every active product (public price information only: no business, subscription or payment data). Each plan's
 * `monthly`/`annual` stay India's; its prices abroad (W9) ride along as `prices`, left out when it has none, so India's bytes are unchanged.
 * shortcut: a plan priced abroad but with no rupee monthly price is not listed (the offer needs India's price); add it if staff ever sell one.
 */
export async function buildPlanCatalogue(now = new Date()): Promise<PlatformPlanCatalogue> {
  const products = await prisma.product.findMany({ where: { status: "ACTIVE" }, orderBy: { key: "asc" }, select: { key: true, name: true } });
  const out = [];
  for (const p of products) out.push({ productKey: p.key, name: p.name, plans: await plansWithPricesAbroad(p.key) });
  return { generatedAt: now.toISOString(), products: out };
}

/** One product's plans on sale: India's offers, each with its prices abroad (W9) as `prices` when it has any. Also what the product's own plans route answers. */
export async function plansWithPricesAbroad(productKey: string): Promise<PlanOffer[]> {
  const abroad = await Promise.all(FOREIGN_PLAN_CURRENCIES.map(async (currency) => ({ currency, plans: await listSellablePlans(productKey, currency) })));
  return (await listSellablePlans(productKey)).map((plan): PlanOffer => {
    const prices: PlanPriceAbroad[] = abroad.flatMap(({ currency, plans: list }) => {
      const offer = list.find((o) => o.id === plan.id);
      return offer ? [{ currency, monthly: offer.monthly, annual: offer.annual }] : [];
    });
    return prices.length ? { ...plan, prices } : plan;
  });
}

/**
 * GET /api/platform/plans: the same scheme as the product list. Signed request in with the platform-reader secret (route-bound, 300 s window), signed
 * answer out. Anything wrong looks the same: 401. In production the request must have come through the proxy over https.
 */
export async function handlePlanCatalogueRequest(request: Request): Promise<Response> {
  const unauthorized = Response.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.NODE_ENV === "production" && request.headers.get("x-forwarded-proto") !== "https") return unauthorized;
  const secrets = await readerSecrets();
  if (!secrets) return unauthorized;
  const verified = verifyRequest(secrets.accept, request.headers, "", { target: requestTarget(request.method, request.url) });
  if (!verified.ok) return unauthorized;
  if (verified.contract > CONTRACT_VERSION) return Response.json({ error: `contract ${verified.contract} is not supported` }, { status: 400 });
  const text = JSON.stringify(await buildPlanCatalogue());
  return new Response(text, { headers: { ...signedHeaders(secrets.sign, verified.id, text), "cache-control": "no-store" } });
}

/** Every product the business is linked to, with its subscription history and paid payments. Null when Ops has no such business. */
export async function buildBusinessBilling(businessId: string, now = new Date()): Promise<PlatformBusinessBilling | null> {
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { id: true } });
  if (!business) return null;
  const links = await prisma.businessProduct.findMany({ where: { businessId }, orderBy: { productKey: "asc" }, select: { productKey: true, product: { select: { name: true } } } });
  const products = [];
  for (const l of links) {
    const unfinished = await prisma.subscriptionPayment.findMany({ where: { businessId, productKey: l.productKey, status: { not: "PAID" } }, orderBy: { createdAt: "desc" }, take: 20, include: { plan: { select: { name: true } } } });
    products.push({
      productKey: l.productKey,
      name: l.product.name,
      billing: await getBillingView(businessId, l.productKey),
      attempts: unfinished.map((p) => ({ id: p.id, planName: p.plan.name, interval: p.interval, total: Number(p.total), status: p.status === "FAILED" ? ("FAILED" as const) : ("PENDING" as const), createdAt: p.createdAt.toISOString(), failureReason: p.failureReason, ...(p.currency !== "INR" ? { currency: currencyOf(p.currency) } : {}) })),
    });
  }
  return { businessId, generatedAt: now.toISOString(), products };
}

/** GET /api/platform/businesses/{businessId}/billing: the same scheme as the plan catalogue. A bad id or an unknown business is a 404 after authentication, never before. */
export async function handleBusinessBillingRequest(request: Request, businessId: string): Promise<Response> {
  const unauthorized = Response.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.NODE_ENV === "production" && request.headers.get("x-forwarded-proto") !== "https") return unauthorized;
  const secrets = await readerSecrets();
  if (!secrets) return unauthorized;
  const verified = verifyRequest(secrets.accept, request.headers, "", { target: requestTarget(request.method, request.url) });
  if (!verified.ok) return unauthorized;
  if (verified.contract > CONTRACT_VERSION) return Response.json({ error: `contract ${verified.contract} is not supported` }, { status: 400 });
  const data = isId("business", businessId) ? await buildBusinessBilling(businessId) : null;
  if (!data) return Response.json({ error: "not_found" }, { status: 404 });
  const text = JSON.stringify(data);
  return new Response(text, { headers: { ...signedHeaders(secrets.sign, verified.id, text), "cache-control": "no-store" } });
}

/**
 * GET /api/platform/businesses/{businessId}/products/{productKey}/billing/payments/{paymentId}/invoice: one paid invoice as a PDF inside signed JSON, for the
 * Platform's Invoices page. The same scheme as the other reads (read-only secret, route-bound, signed answer carrying the request id).
 */
export async function handlePlatformInvoiceRequest(request: Request, params: { businessId: string; productKey: string; paymentId: string }): Promise<Response> {
  const unauthorized = Response.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.NODE_ENV === "production" && request.headers.get("x-forwarded-proto") !== "https") return unauthorized;
  const secrets = await readerSecrets();
  if (!secrets) return unauthorized;
  const verified = verifyRequest(secrets.accept, request.headers, "", { target: requestTarget(request.method, request.url) });
  if (!verified.ok) return unauthorized;
  if (verified.contract > CONTRACT_VERSION) return Response.json({ error: `contract ${verified.contract} is not supported` }, { status: 400 });
  const found = isId("business", params.businessId) && isProductKey(params.productKey) ? await renderPaymentInvoice(params.paymentId, { businessId: params.businessId, productKey: params.productKey }) : null;
  if (!found) return Response.json({ error: "not_found" }, { status: 404 });
  const text = JSON.stringify({ fileName: found.fileName, pdfBase64: Buffer.from(found.bytes).toString("base64") });
  return new Response(text, { headers: { ...signedHeaders(secrets.sign, verified.id, text), "cache-control": "no-store" } });
}

/** GET .../billing/refunds/{refundId}/credit-note: one credit note as a PDF inside signed JSON, for the Account. Same scheme as the invoice read; scoped to the business and product. */
export async function handlePlatformCreditNoteRequest(request: Request, params: { businessId: string; productKey: string; refundId: string }): Promise<Response> {
  const unauthorized = Response.json({ error: "unauthorized" }, { status: 401 });
  if (process.env.NODE_ENV === "production" && request.headers.get("x-forwarded-proto") !== "https") return unauthorized;
  const secrets = await readerSecrets();
  if (!secrets) return unauthorized;
  const verified = verifyRequest(secrets.accept, request.headers, "", { target: requestTarget(request.method, request.url) });
  if (!verified.ok) return unauthorized;
  if (verified.contract > CONTRACT_VERSION) return Response.json({ error: `contract ${verified.contract} is not supported` }, { status: 400 });
  const found = isId("business", params.businessId) && isProductKey(params.productKey) ? await renderCreditNote(params.refundId, { businessId: params.businessId, productKey: params.productKey }) : null;
  if (!found) return Response.json({ error: "not_found" }, { status: 404 });
  const text = JSON.stringify({ fileName: found.fileName, pdfBase64: Buffer.from(found.bytes).toString("base64") });
  return new Response(text, { headers: { ...signedHeaders(secrets.sign, verified.id, text), "cache-control": "no-store" } });
}
