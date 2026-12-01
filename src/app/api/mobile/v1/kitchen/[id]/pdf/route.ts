import { GET as kitchenSheetPdf } from "@/app/(app)/kitchen-dashboard/[id]/pdf/route";
import { mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/** The kitchen sheet PDF: the web route itself (same permission, location and content), with its refusals answered as the app's JSON errors. */
export const GET = mobileRoute((request: Request, context: { params: Promise<{ id: string }> }) => kitchenSheetPdf(request, context));
