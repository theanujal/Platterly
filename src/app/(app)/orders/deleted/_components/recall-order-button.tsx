"use client";

import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Undo2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { IconInput } from "@/components/ui/icon-input";
import { Label } from "@/components/ui/label";
import { useKitchenToday } from "@/lib/time/use-kitchen-today";
import { recallOrderAction } from "../../actions";

/** Asks for the new event date, brings the order back and opens it (#220). `severalDays` adds the line about the other days. */
export function RecallOrderButton({ orderId, orderLabel, severalDays }: { orderId: string; orderLabel: string; severalDays: boolean }) {
  const router = useRouter();
  const t = useTranslations("orders.deleted");
  const tCommon = useTranslations("common");
  const today = useKitchenToday();
  const dateId = useId();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function recall(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await recallOrderAction(orderId, date);
    if (!result.ok) {
      setPending(false);
      return setError(result.error);
    }
    router.push(`/orders/${orderId}`);
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button type="button" variant="outline" />}>
        <Undo2 data-icon="inline-start" />
        {t("recall")}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={(event) => void recall(event)} className="contents">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("recallTitle", { order: orderLabel })}</AlertDialogTitle>
            <AlertDialogDescription>{t("recallBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={dateId}>{t("newDate")}</Label>
            <IconInput icon={CalendarDays} id={dateId} type="date" required min={today} value={date} onChange={(event) => setDate(event.target.value)} />
            {severalDays && <p className="text-xs text-muted-foreground">{t("otherDays")}</p>}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <Button type="submit" disabled={pending || !date}>
              {pending ? t("recalling") : t("recall")}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
