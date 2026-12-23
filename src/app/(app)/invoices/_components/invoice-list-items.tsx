import { User, CalendarDays, MapPin } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import type { Locale } from "@platterly/messages";
import { TableCell } from "@/components/ui/table";
import { longDate } from "@/modules/invoices/invoice-format";
import { docMoney } from "@/lib/money/format";
import type { InvoiceDisplayStatus } from "@/modules/invoices/invoice-status";
import { InvoiceStatusBadge, InvoiceTypeBadge } from "./invoice-badges";

/** What one row of the invoice list shows (from `listInvoices`). */
export interface InvoiceListItem {
  number: string;
  type: "INVOICE" | "RECEIPT";
  customerName: string;
  total: number;
  paid: number;
  /** The invoice's own currency (W4); old rows read INR. */
  currency?: string;
  dueDate: Date | null;
  order: { orderNumber: string | null; venue: string | null };
}

/** Under the amount: "Payment received" on a receipt, else what is paid or still pending. */
function AmountNote({ invoice }: { invoice: InvoiceListItem }) {
  const t = useTranslations("invoices.list");
  const amount = docMoney(invoice.currency);
  const pendingAmount = Math.max(invoice.total - invoice.paid, 0);
  if (invoice.type === "RECEIPT") return <span className="text-xs text-success">{t("received")}</span>;
  if (invoice.paid > 0) return <span className="text-xs text-info">{t("paid", { amount: amount(invoice.paid) })}</span>;
  return <span className="text-xs text-destructive">{t("pending", { amount: amount(pendingAmount) })}</span>;
}

export function InvoiceCard({ invoice, status }: { invoice: InvoiceListItem; status: InvoiceDisplayStatus }) {
  const t = useTranslations("invoices.list");
  const amount = docMoney(invoice.currency);
  const venue = invoice.order.venue;
  return (
    <div className="flex h-full flex-col gap-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <span className="text-sm font-semibold text-primary">{invoice.number}</span>
        <InvoiceStatusBadge status={status} />
      </div>
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <User className="size-5" />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-base font-semibold">{invoice.customerName}</span>
          {venue && (
            <span className="flex min-w-0 items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" />
              <span className="truncate">{venue}</span>
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <InvoiceTypeBadge type={invoice.type} />
        {invoice.order.orderNumber && <span className="text-xs text-muted-foreground">{invoice.order.orderNumber}</span>}
      </div>
      <div className="mt-auto flex items-end justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-muted-foreground">{t("amount")}</span>
          <span className="text-xl font-bold">{amount(invoice.total)}</span>
        </div>
        <AmountNote invoice={invoice} />
      </div>
    </div>
  );
}

export function InvoiceListCells({ invoice, status }: { invoice: InvoiceListItem; status: InvoiceDisplayStatus }) {
  const t = useTranslations("invoices.list");
  const amount = docMoney(invoice.currency);
  const locale = useLocale() as Locale;
  const venue = invoice.order.venue;
  // Longer words (Tamil) pushed the status column past the table's edge at 1280; amount note and date may wrap there. English unchanged.
  const wrap = locale === "en" ? "" : " whitespace-normal";
  return (
    <>
      <TableCell className="px-3 py-3 font-semibold text-primary">{invoice.number}</TableCell>
      <TableCell className="px-3 py-3">
        <InvoiceTypeBadge type={invoice.type} />
      </TableCell>
      <TableCell className="px-3 py-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <User className="size-5" />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="max-w-44 truncate font-semibold">{invoice.customerName}</span>
            {venue && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3.5 shrink-0" />
                <span className="max-w-44 truncate">{venue}</span>
              </span>
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="px-3 py-3 text-sm text-muted-foreground">{invoice.order.orderNumber ?? "—"}</TableCell>
      <TableCell className={`px-3 py-3${wrap}`}>
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">{amount(invoice.total)}</span>
          <AmountNote invoice={invoice} />
        </div>
      </TableCell>
      <TableCell className={`px-3 py-3${wrap}`}>
        <div className="flex items-center gap-2 text-sm">
          <CalendarDays className="size-5 shrink-0 text-muted-foreground" />
          {invoice.type === "RECEIPT" ? "—" : invoice.dueDate ? longDate(invoice.dueDate, locale) : t("onReceipt")}
        </div>
      </TableCell>
      <TableCell className="px-3 py-3">
        <InvoiceStatusBadge status={status} />
      </TableCell>
    </>
  );
}
