"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Download, Receipt, Send } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cancelInvoiceAction, createInvoiceAction, sendInvoiceAction } from "../actions";

export function InvoiceHeaderActions({ invoiceId, type, canSend, canCancel, cancellable }: { invoiceId: string; type: "INVOICE" | "RECEIPT"; canSend: boolean; canCancel: boolean; cancellable: boolean }) {
  const t = useTranslations("invoices.actions");
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(task: () => ReturnType<typeof sendInvoiceAction>, fallback: string) {
    setPending(true);
    const result = await task();
    setPending(false);
    setNotice(result.ok ? { ok: true, text: result.message ?? fallback } : { ok: false, text: result.error });
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" size="md" render={<a href={`/invoices/${invoiceId}/pdf`} download />} nativeButton={false}>
          <Download />
          {t("downloadPdf")}
        </Button>
        {canSend && (
          <Button type="button" variant="outline" size="md" disabled={pending} onClick={() => run(() => sendInvoiceAction(invoiceId), t("sent"))}>
            <Send />
            {type === "RECEIPT" ? t("sendReceipt") : t("sendInvoice")}
          </Button>
        )}
        {canCancel && cancellable && type === "INVOICE" && (
          <Button type="button" variant="outline" size="md" className="text-destructive" disabled={pending} onClick={() => run(() => cancelInvoiceAction(invoiceId), t("cancelled"))}>
            {t("cancel")}
          </Button>
        )}
      </div>
      {notice && (
        <p role={notice.ok ? "status" : "alert"} className={notice.ok ? "max-w-sm text-right text-sm text-success" : "max-w-sm text-right text-sm text-destructive"}>
          {notice.text}
        </p>
      )}
    </div>
  );
}

/** "Create Invoice" on the Order page. GST fields only appear when the kitchen has GST on its invoices. */
export function CreateInvoiceButton({ orderId, gstEnabled, defaultDueDate, defaultGstType = "CGST_SGST", defaultGstRate = 5 }: { orderId: string; gstEnabled: boolean; defaultDueDate: string; defaultGstType?: string; defaultGstRate?: number }) {
  const t = useTranslations("payments.create");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [gstType, setGstType] = useState(defaultGstType);
  const [gstRate, setGstRate] = useState(String(defaultGstRate));
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setError(null);
    setPending(true);
    const result = await createInvoiceAction(orderId, { gstType: gstType === "IGST" ? "IGST" : "CGST_SGST", gstRate: Number(gstRate), dueDate });
    setPending(false);
    if (!result.ok) return setError(result.error);
    setOpen(false);
    router.push(`/invoices/${result.invoiceId}`);
  }

  return (
    <>
      <Button type="button" variant="outline" size="md" onClick={() => setOpen(true)}>
        <Receipt />
        {t("button")}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="inv-due">{t("due")}</Label>
              <IconInput icon={Check} id="inv-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            {gstEnabled && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="inv-gst-type">{t("gstType")}</Label>
                  <Select items={{ CGST_SGST: t("gstTypes.CGST_SGST"), IGST: t("gstTypes.IGST") }} value={gstType} onValueChange={(v) => setGstType(v ?? gstType)}>
                    <SelectTrigger id="inv-gst-type" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CGST_SGST">{t("gstTypes.CGST_SGST")}</SelectItem>
                      <SelectItem value="IGST">{t("gstTypes.IGST")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="inv-gst-rate">{t("gstRate")}</Label>
                  <IconInput icon={Check} id="inv-gst-rate" type="number" min={0} max={28} step="0.5" value={gstRate} onChange={(e) => setGstRate(e.target.value)} />
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-2">{t("gstNote")}</p>
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button type="button" disabled={pending} onClick={submit}>
              {pending ? t("creating") : t("button")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Once an order has an invoice: a Download invoice button (the PDF), and a small link to the invoice page itself. */
export function OpenInvoiceLink({ invoiceId, number }: { invoiceId: string; number: string }) {
  const t = useTranslations("payments.open");
  return (
    <>
      <Button variant="outline" size="md" render={<a href={`/invoices/${invoiceId}/pdf`} download />} nativeButton={false}>
        <Download />
        {t("download")}
      </Button>
      <Link href={`/invoices/${invoiceId}`} className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline">
        <Receipt className="size-3.5" />
        {t("view", { number })}
      </Link>
    </>
  );
}
