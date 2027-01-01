import { billingRoute } from "@/modules/billing/api";
import { plansWithPricesAbroad } from "@/modules/platform-list/platform-plans";

export const dynamic = "force-dynamic";

/** GET: the paid plans on sale for this product, with GST worked out, and their prices abroad (W9) (signed by the product, answer signed by ops). */
export async function GET(request: Request, { params }: { params: Promise<{ productKey: string }> }) {
  const { productKey } = await params;
  return billingRoute(request, productKey, async () => ({ body: { plans: await plansWithPricesAbroad(productKey) } }));
}
