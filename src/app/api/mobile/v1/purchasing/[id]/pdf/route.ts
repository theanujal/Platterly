import { GET as purchaseOrderPdf } from "@/app/(app)/purchasing/[id]/pdf/route";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The purchase order PDF: the web route itself (same permission, location, and no prices without supplierCosts), refusals as the app's JSON errors. */
export const GET = mobileRoute((request: Request, context: { params: Promise<{ id: string }> }) => purchaseOrderPdf(request, context));
