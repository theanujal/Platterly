import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireActiveOrganization, requirePermission, hasPermission, requireSensitive } from "@/lib/auth/require-session";
import { assertOrderAtMyLocation } from "@/modules/locations/active-location";
import { getInvoice, confirmedPaidForOrder, invoiceTaxChoice } from "@/modules/invoices/invoice";
import { invoiceDisplayStatus } from "@/modules/invoices/invoice-status";
import { buildInvoiceDocument } from "@/modules/invoices/invoice-document";
import { listOrderPayments } from "@/modules/payments/payment";
import { PageBreadcrumb } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { InvoiceStatusBadge, InvoiceTypeBadge } from "../_components/invoice-badges";
import { InvoiceHeaderActions, InvoiceTaxSwitch } from "../_components/invoice-actions";
import { InvoicePaper } from "../_components/invoice-paper";
import { customerHasApproved } from "@/modules/payments/payment-math";
import { PaymentsPanel, type PaymentRowData } from "../_components/payments-panel";
import { getLocale, getTimeZone, getTranslations } from "next-intl/server";
import type { Locale } from "@platterly/messages";
import type { Translate } from "@/lib/errors";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("invoices.meta");
  return { title: t("detail"), robots: { index: false, follow: false } };
}

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { organizationId, session } = await requireActiveOrganization();
  await requirePermission({ invoices: ["view"] }, organizationId);
  // commercialDocuments is sensitive data, separate from the module (AJ, 2026-10-17).
  await requireSensitive("commercialDocuments", organizationId);
  const invoice = await getInvoice(organizationId, id);
  if (!invoice) notFound();
  await assertOrderAtMyLocation(organizationId, session.user.id, invoice.orderId);

  const [paid, payments, canEditInvoice, canDelete, canRecord, canManage] = await Promise.all([
    confirmedPaidForOrder(invoice.orderId),
    listOrderPayments(organizationId, invoice.orderId),
    hasPermission({ invoices: ["edit"] }, organizationId),
    hasPermission({ invoices: ["delete"] }, organizationId),
    hasPermission({ payments: ["create"] }, organizationId),
    hasPermission({ payments: ["manage"] }, organizationId),
  ]);
  const tax = canEditInvoice ? await invoiceTaxChoice(organizationId, invoice.id) : null;
  const t = await getTranslations();
  const orderTotal = Number(invoice.order.total);
  const status = invoiceDisplayStatus(invoice.status, invoice.dueDate);
  const rows: PaymentRowData[] = payments.map((p) => ({
    id: p.id,
    amount: Number(p.amount),
    type: p.type,
    method: p.method,
    source: p.source,
    status: p.status,
    receivedAt: p.receivedAt.toISOString(),
    reference: p.reference,
    receipt: p.receipt ? { id: p.receipt.id, number: p.receipt.number } : null,
  }));

  return (
    <div className="flex flex-col gap-4 p-6 md:p-8">
      <PageBreadcrumb items={[{ label: t("shell.nav.dashboard"), href: "/dashboard" }, { label: t("invoices.list.title"), href: "/invoices" }, { label: invoice.number }]} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
            {invoice.number}
            <InvoiceStatusBadge status={status} />
            <InvoiceTypeBadge type={invoice.type} />
          </h1>
          <p className="text-sm text-muted-foreground">{t("invoices.detail.for", { order: invoice.order.orderNumber ?? t("invoices.detail.thisOrder"), customer: invoice.customerName })}</p>
        </div>
        <InvoiceHeaderActions invoiceId={invoice.id} type={invoice.type} canSend={canEditInvoice && invoice.status !== "CANCELLED"} canCancel={canDelete} cancellable={invoice.status !== "CANCELLED" && invoice.status !== "PAID" && invoice.status !== "PARTIALLY_PAID"} />
      </div>
      {tax && <InvoiceTaxSwitch invoiceId={invoice.id} tax={tax} />}
      <Separator />
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <InvoicePaper doc={buildInvoiceDocument(invoice, paid)} t={(await getTranslations("invoices.paper")) as unknown as Translate} locale={(await getLocale()) as Locale} timeZone={await getTimeZone()} />
        <PaymentsPanel orderId={invoice.orderId} invoiceId={invoice.type === "INVOICE" ? invoice.id : undefined} total={orderTotal} paid={paid} balance={Math.max(orderTotal - paid, 0)} payments={rows} canRecord={canRecord} canManage={canManage} recordBlocked={!customerHasApproved(invoice.order.status)} />
      </div>
    </div>
  );
}
