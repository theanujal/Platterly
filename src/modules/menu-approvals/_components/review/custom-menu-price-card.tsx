"use client";

import { Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormSection } from "@/app/(app)/orders/_components/order-form-parts";
import { useMoney } from "@/lib/money/use-money";
import type { ApprovalPending } from "./types";

/**
 * "Quote the price per plate": a Custom Menu's dishes come from the customer with no price, so the kitchen quotes it here. The menu can't
 * be sent until it is quoted. Only someone who may change order prices (`canQuote`) and only while the menu is with the team gets the
 * field; everyone else sees the price, or why there is none yet.
 */
export function CustomMenuPriceCard({
  pricePerPlate,
  onPriceChange,
  quotedAmount,
  menuGuests,
  pending,
  onSave,
  canQuote = true,
  savedPrice,
  withTeam,
}: {
  pricePerPlate: string;
  onPriceChange: (value: string) => void;
  /** Price x guests while the field holds a number, else null. */
  quotedAmount: number | null;
  menuGuests: number;
  pending: ApprovalPending;
  onSave: () => void;
  /** The viewer may change order prices (`menus: approve` and `orders: edit`). */
  canQuote?: boolean;
  /** The quote already saved on the menu, or null. */
  savedPrice?: number | null;
  /** The menu is still with the team (Needs Review or Changes Requested): the only time a quote can change. */
  withTeam?: boolean;
}) {
  const t = useTranslations("menuApprovalReview.price");
  const { money, symbol } = useMoney();
  if (!canQuote) {
    const quoted = savedPrice !== null && savedPrice !== undefined;
    return (
      <FormSection icon={Wallet} title={t("title")} description={t("descriptionReadOnly")}>
        <div className="flex flex-col gap-1 text-sm" data-testid="custom-price-readonly">
          {quoted ? (
            <p>
              {t.rich("quoted", {
                price: money(savedPrice),
                total: money(savedPrice * menuGuests),
                guests: menuGuests,
                strong: (chunks) => <span className="font-medium">{chunks}</span>,
              })}
            </p>
          ) : (
            <p className="text-warning">{t("notQuoted")}</p>
          )}
          <p className="text-muted-foreground">{withTeam === false ? t("locked") : t("onlyEditors")}</p>
        </div>
      </FormSection>
    );
  }
  return (
    <FormSection icon={Wallet} title={t("title")} description={t("description")}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ma-price">{t("label", { symbol })}</Label>
          <Input id="ma-price" type="number" min={0} className="w-40" value={pricePerPlate} onChange={(e) => onPriceChange(e.target.value)} />
        </div>
        <Button type="button" size="md" disabled={pending !== null} onClick={onSave}>
          {pending === "price" ? t("saving") : t("save")}
        </Button>
        {quotedAmount !== null && <span className="pb-2 text-sm text-muted-foreground">{t("amount", { amount: money(quotedAmount), guests: menuGuests })}</span>}
      </div>
      {savedPrice === null && <p className="text-sm text-muted-foreground">{t("needed")}</p>}
    </FormSection>
  );
}
