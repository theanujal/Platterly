import { AlertTriangle, Check, CircleCheck, CreditCard, FileText, Receipt, Send, ClipboardCheck, Clock, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { INVOICE_STATUS_VARIANT, type InvoiceDisplayStatus } from "@/modules/invoices/invoice-status";

const STATUS_ICON = { DRAFT: FileText, SENT: Send, PARTIALLY_PAID: CreditCard, PAID: Check, OVERDUE: AlertTriangle, CANCELLED: X } as const;

export function InvoiceStatusBadge({ status }: { status: InvoiceDisplayStatus }) {
  const t = useTranslations("invoices.status");
  const Icon = STATUS_ICON[status];
  return (
    <Badge variant={INVOICE_STATUS_VARIANT[status]}>
      <Icon data-icon="inline-start" />
      {t(status)}
    </Badge>
  );
}

export function InvoiceTypeBadge({ type }: { type: "INVOICE" | "RECEIPT" }) {
  const t = useTranslations("invoices.type");
  const Icon = type === "RECEIPT" ? ClipboardCheck : Receipt;
  return (
    <Badge variant="outline">
      <Icon data-icon="inline-start" />
      {t(type)}
    </Badge>
  );
}

export function PaymentStatusBadge({ status }: { status: "PENDING" | "CONFIRMED" | "FAILED" }) {
  const t = useTranslations("payments.status");
  if (status === "CONFIRMED")
    return (
      <Badge variant="success">
        <CircleCheck data-icon="inline-start" />
        {t("CONFIRMED")}
      </Badge>
    );
  if (status === "FAILED")
    return (
      <Badge variant="danger">
        <X data-icon="inline-start" />
        {t("FAILED")}
      </Badge>
    );
  return (
    <Badge variant="warning">
      <Clock data-icon="inline-start" />
      {t("PENDING")}
    </Badge>
  );
}
