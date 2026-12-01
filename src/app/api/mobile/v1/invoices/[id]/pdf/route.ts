import { GET as invoicePdf } from "@/app/(app)/invoices/[id]/pdf/route";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The invoice PDF: the web route itself (invoices:view plus the commercialDocuments key, and the location), refusals as the app's JSON errors. */
export const GET = mobileRoute((request: Request, context: { params: Promise<{ id: string }> }) => invoicePdf(request, context));
