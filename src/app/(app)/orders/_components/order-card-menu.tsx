"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { MoreVertical, Pencil, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLinkItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { deleteOrderAction } from "../actions";

interface OrderCardMenuProps {
  orderId: string;
  orderLabel: string;
  customerName: string;
  canEdit: boolean;
  canDelete: boolean;
}

/**
 * The 3-dot actions menu on an Orders card. Sits outside the card's
 * stretched link (see order-card.tsx), so opening it never navigates.
 * Delete's confirmation dialog is rendered beside the menu, not inside it —
 * a dialog owned by a menu item unmounts the moment the menu closes.
 */
export function OrderCardMenu({ orderId, orderLabel, customerName, canEdit, canDelete }: OrderCardMenuProps) {
  const router = useRouter();
  const t = useTranslations("orders.cardMenu");
  const tCommon = useTranslations("common");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canEdit && !canDelete) return null;

  async function handleDelete() {
    setPending(true);
    setError(null);
    const result = await deleteOrderAction(orderId);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setConfirmOpen(false);
    router.refresh();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" className="bg-muted text-muted-foreground hover:bg-muted/70" aria-label={t("actionsFor", { order: orderLabel })} />}
        >
          <MoreVertical className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {canEdit && (
            <DropdownMenuLinkItem render={<Link href={`/orders/${orderId}`} />}>
              <Pencil />
              {t("viewEdit")}
            </DropdownMenuLinkItem>
          )}
          {canDelete && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => {
                setError(null);
                setConfirmOpen(true);
              }}
            >
              <Trash2 />
              {t("delete")}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("confirmTitle", { customer: customerName })}</AlertDialogTitle>
            <AlertDialogDescription>{t("confirmBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" disabled={pending} onClick={handleDelete}>
              {pending ? t("deleting") : tCommon("delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
