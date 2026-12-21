"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RecordPaymentDialog } from "@/app/(app)/invoices/_components/payments-panel";

/**
 * "Record payment" straight from the Overdue Payments list (AJ, 2026-10-12): the Accounts team cannot open the order
 * page, so the same dialog the order page uses opens here. It refreshes the page on success, which drops a paid order.
 */
export function RecordPaymentButton({ orderId, orderLabel, total, paid, balance }: { orderId: string; orderLabel: string; total: number; paid: number; balance: number }) {
  const t = useTranslations("invoices.overdue");
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // Indic labels (ta, te, ml) are too long for the Finance table at 1280 px on one line, so there they may wrap. English unchanged.
  const wrap = useLocale() === "en" ? "" : " h-auto min-h-9 py-1.5 text-left whitespace-normal";
  return (
    <>
      <Button type="button" size="md" variant="outline" aria-label={t("recordAria", { order: orderLabel })} onClick={() => setOpen(true)} className={`relative z-10${wrap}`}>
        <Banknote data-icon="inline-start" />
        {t("record")}
      </Button>
      {done && <span className="sr-only" role="status">{done}</span>}
      {open && <RecordPaymentDialog open={open} onOpenChange={setOpen} orderId={orderId} balance={balance} paid={paid} total={total} onDone={setDone} />}
    </>
  );
}
