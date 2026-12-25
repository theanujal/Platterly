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
import { Switch } from "@/components/ui/switch";
import { useMoney } from "@/lib/money/use-money";
import { taxLabel, taxOn, type TaxLine } from "@platterly/contract/tax";
import { gstLines } from "@/modules/orders/order-tax";
import type { InvoiceTaxChoice } from "@/modules/invoices/invoice";
import { cancelInvoiceAction, createInvoiceAction, sendInvoiceAction, setInvoiceTaxAction } from "../actions";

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

/** The total the invoice will have, with each tax, and what that does to the order's total. Shown before the change is made (W6). */
function TaxPreview({ tax, lines }: { tax: InvoiceTaxChoice; lines: TaxLine[] }) {
  const t = useTranslations("payments.tax");
  const { money } = useMoney();
  const { gross, lines: charged } = taxOn(tax.net, lines);
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-border p-3 text-sm tabular-nums" data-testid="invoice-tax-preview">
      {charged.map((line) => (
        <div key={line.name} className="flex justify-between gap-3">
          <span className="text-muted-foreground">{taxLabel(line)}</span>
          <span>{money(line.amount)}</span>
        </div>
      ))}
      <div className="flex justify-between gap-3 font-semibold">
        <span>{t("invoiceTotal")}</span>
        <span>{money(gross)}</span>
      </div>
      {Math.abs(gross - tax.total) >= 0.005 && <p className="text-xs text-muted-foreground">{t("changes", { from: money(tax.total), to: money(gross) })}</p>}
    </div>
  );
}

/** "Charge tax" on an invoice that has not been sent. The new total is shown first; saving changes the order too. */
export function InvoiceTaxSwitch({ invoiceId, tax }: { invoiceId: string; tax: InvoiceTaxChoice }) {
  const t = useTranslations("payments.tax");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const next = !tax.on;

  async function save() {
    setPending(true);
    const result = await setInvoiceTaxAction(invoiceId, next);
    setPending(false);
    if (!result.ok) return setError(result.error);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <div className="flex items-center gap-2.5" data-testid="invoice-tax">
        <Label htmlFor="invoice-tax-switch">{tax.india ? t("chargeGst") : t("chargeTax")}</Label>
        <Switch
          id="invoice-tax-switch"
          checked={tax.on}
          onCheckedChange={() => {
            setError(null);
            setOpen(true);
          }}
        />
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">{next ? t("onTitle") : t("offTitle")}</DialogTitle>
            {!next && <DialogDescription>{tax.extra ? t("none") : t("inside")}</DialogDescription>}
          </DialogHeader>
          {tax.extra && <TaxPreview tax={tax} lines={next ? tax.lines : []} />}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              {tc("cancel")}
            </Button>
            <Button type="button" disabled={pending} onClick={save}>
              {t("confirm")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** "Create Invoice" on the Order page. `tax` is null when there is no tax to charge; the GST rate and type only appear in India. */
export function CreateInvoiceButton({ orderId, tax, defaultDueDate }: { orderId: string; tax: InvoiceTaxChoice | null; defaultDueDate: string }) {
  const t = useTranslations("payments.create");
  const tTax = useTranslations("payments.tax");
  const tc = useTranslations("common");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [charge, setCharge] = useState(tax?.on ?? false);
  const [gstType, setGstType] = useState<string>(tax?.gst?.type ?? "CGST_SGST");
  const [gstRate, setGstRate] = useState(String(tax?.gst?.rate ?? 5));
  const [dueDate, setDueDate] = useState(defaultDueDate);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const type = gstType === "IGST" ? "IGST" : "CGST_SGST";
  const gst = tax?.gst && charge ? { gstType: type, gstRate: Number(gstRate) } as const : {};
  // An untouched GST keeps the order's own lines, so the preview and the saved invoice are the same to the paisa.
  const typed = tax?.gst && (type !== tax.gst.type || Number(gstRate) !== tax.gst.rate) ? gstLines(Number(gstRate), type) : (tax?.lines ?? []);

  async function submit() {
    setError(null);
    setPending(true);
    const result = await createInvoiceAction(orderId, { ...gst, ...(tax && charge !== tax.on ? { chargeTax: charge } : {}), dueDate });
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
            {tax && (
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="inv-tax">{tax.india ? tTax("chargeGst") : tTax("chargeTax")}</Label>
                <Switch id="inv-tax" checked={charge} onCheckedChange={setCharge} />
              </div>
            )}
            {tax?.gst && charge && (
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
                <p className="text-xs text-muted-foreground sm:col-span-2">{tax.extra ? t("gstOnTop") : t("gstNote")}</p>
              </div>
            )}
            {tax && !tax.extra && !charge && <p className="text-xs text-muted-foreground">{tTax("inside")}</p>}
            {tax?.extra && <TaxPreview tax={tax} lines={charge ? typed : []} />}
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
