import { hostKind, requestHost, originFor } from "@/lib/routing/hosts";
import { getSession } from "@/lib/session";
import { profileStatus } from "@/modules/store/billing-profile";
import { opsKeyFor } from "@/modules/store/keys";
import { saveStoreBillingDetails } from "@/modules/store/product-billing-profiles";

// PUT /api/store/billing-profile { productKey, fields }: the Store's Confirm payment form saves a product's missing billing details before the payment starts (#169).
// Store host only, same-origin JSON only; the business is the signed-in Admin's own, never one the request names.
const NO_STORE = { "cache-control": "no-store" };
const KEY = /^[a-z][a-z0-9_-]{0,39}$/;

export async function PUT(request: Request) {
  if (hostKind(requestHost(request.headers)) !== "store") return Response.json({ error: "not_found" }, { status: 404 });
  if (request.headers.get("origin") !== originFor("store") || !(request.headers.get("content-type") ?? "").startsWith("application/json")) return Response.json({ error: "forbidden" }, { status: 403, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { productKey?: unknown; fields?: unknown } | null;
  if (!body || typeof body !== "object" || typeof body.productKey !== "string" || !KEY.test(body.productKey)) return Response.json({ error: "bad_request" }, { status: 400, headers: NO_STORE });
  const result = await saveStoreBillingDetails(await getSession(), opsKeyFor(body.productKey), body.fields);
  if (result.ok) return Response.json({ status: "ok" }, { headers: NO_STORE });
  if (result.reason === "conflict" && "current" in result) return Response.json({ status: "conflict", message: "Your billing details were changed somewhere else just now. Please check them and try again." }, { status: 409, headers: NO_STORE });
  return Response.json({ status: result.reason, ...(result.fields ? { fields: result.fields } : {}), ...(result.reason === "rejected" && result.message ? { message: result.message } : {}) }, { status: profileStatus(result.reason), headers: NO_STORE });
}
