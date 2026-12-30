import { resolveToken } from "@/lib/secure-access/token";
import { getInvoiceForCustomer } from "@/modules/invoices/invoice";
import { renderInvoicePdf } from "@/modules/invoices/invoice-pdf";
import { buildInvoiceDocument } from "@/modules/invoices/invoice-document";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { countryOfKitchen } from "@/modules/payments/tax-settings";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const resolved = await resolveToken(token);
  const data = resolved && resolved.resourceType === "INVOICE" ? await getInvoiceForCustomer(resolved.organizationId, resolved.resourceId) : null;
  if (!resolved || !data) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(renderInvoicePdf(buildInvoiceDocument(data.invoice, data.paid), await getTenantTimeZone(resolved.organizationId), (await countryOfKitchen(resolved.organizationId)).paper)), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${data.invoice.number}.pdf"`, "Cache-Control": "private, no-store" },
  });
}
