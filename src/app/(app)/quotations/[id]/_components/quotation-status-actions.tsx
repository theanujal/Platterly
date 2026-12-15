"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { sendQuotationAction, markQuotationExpiredAction, convertQuotationToOrderAction, deleteQuotationAction } from "../../actions";
import type { QuotationStatus } from "@/generated/prisma/enums";

const SENDABLE: QuotationStatus[] = ["DRAFT", "CHANGES_REQUESTED"];
const EXPIRABLE: QuotationStatus[] = ["DRAFT", "SENT", "VIEWED", "CHANGES_REQUESTED"];

interface QuotationStatusActionsProps {
  quotationId: string;
  status: QuotationStatus;
  hasOrder: boolean;
}

export function QuotationStatusActions({ quotationId, status, hasOrder }: QuotationStatusActionsProps) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);

  async function run(name: string, action: () => Promise<{ ok: boolean; error?: string; orderId?: string; notice?: string }>) {
    setPending(name);
    setError(null);
    setNotice(null);
    const result = await action();
    setPending(null);
    if (!result.ok) {
      setError(result.error ?? t("orders.errors.somethingWrong"));
      return;
    }
    if (result.orderId) {
      router.push(`/orders/${result.orderId}`);
      return;
    }
    if (result.notice) setNotice(result.notice);
    router.refresh();
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {SENDABLE.includes(status) && (
          <Button disabled={pending !== null} onClick={() => run("send", () => sendQuotationAction(quotationId))}>
            {pending === "send" ? t("orders.form.sending") : t("quotations.actions.send")}
          </Button>
        )}
        {status === "ACCEPTED" && !hasOrder && (
          <Button disabled={pending !== null} onClick={() => run("convert", () => convertQuotationToOrderAction(quotationId))}>
            {pending === "convert" ? t("quotations.actions.converting") : t("quotations.actions.convert")}
          </Button>
        )}
        {status === "ACCEPTED" && hasOrder && (
          <Button variant="outline" render={<Link href="/orders" />} nativeButton={false}>
            {t("quotations.actions.viewOrder")}
          </Button>
        )}
        {EXPIRABLE.includes(status) && (
          <Button
            variant="outline"
            disabled={pending !== null}
            onClick={() => run("expire", () => markQuotationExpiredAction(quotationId))}
          >
            {pending === "expire" ? t("quotations.actions.expiring") : t("quotations.actions.expire")}
          </Button>
        )}
        <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
          <AlertDialogTrigger render={<Button variant="outline" className="text-destructive hover:bg-destructive/10 hover:text-destructive" />}>
            <Trash2 data-icon="inline-start" />
            {t("common.delete")}
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("quotations.actions.deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("quotations.actions.deleteBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={pending !== null}
                onClick={() => run("delete", async () => {
                  const result = await deleteQuotationAction(quotationId);
                  if (result.ok) router.push("/quotations");
                  return result;
                })}
              >
                {pending === "delete" ? t("orders.cardMenu.deleting") : t("common.delete")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {notice && (
        <p role="status" className="max-w-md text-right text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
