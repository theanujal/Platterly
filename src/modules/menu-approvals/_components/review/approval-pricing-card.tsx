"use client";

import { taxLabel, type ChargedTaxLine } from "@platterly/contract/tax";
import { Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { SummaryCard } from "@/app/(app)/orders/_components/order-form-parts";
import { useMoney } from "@/lib/money/use-money";

/** "Pricing Summary": the live totals of the planner draft (computed by the one pricing rule) and the change since the last version sent. */
export function ApprovalPricingCard({
  menuAmount,
  extrasAmount,
  childrenCharge,
  chargesAndDiscount,
  taxLines,
  total,
  sinceLastSent,
  lastSentTotal,
  dirty,
}: {
  menuAmount: number;
  extrasAmount: number;
  childrenCharge: number;
  chargesAndDiscount: number;
  /** The tax on top (W6); empty when the order charges none. */
  taxLines: ChargedTaxLine[];
  total: number;
  /** Total minus the last version sent, or null before the first send. */
  sinceLastSent: number | null;
  lastSentTotal: number | null;
  /** The planner has edits that are not saved yet. */
  dirty: boolean;
}) {
  const t = useTranslations("menuApprovalReview.pricing");
  const { money } = useMoney();
  return (
    <SummaryCard icon={Wallet} title={t("title")} description={t("description")}>
      <div className="flex flex-col gap-2.5 text-sm">
        {[
          { label: t("menuAmount"), amount: menuAmount },
          { label: t("extras"), amount: extrasAmount },
          { label: t("children"), amount: childrenCharge },
          { label: t("charges"), amount: chargesAndDiscount },
          ...taxLines.map((line) => ({ label: taxLabel(line), amount: line.amount })),
        ].map((row) => (
          <div key={row.label} className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground">{row.label}</span>
            <span className="font-medium">{money(row.amount)}</span>
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3 rounded-lg bg-accent px-4 py-3 font-semibold text-accent-foreground">
        <span>{t("grandTotal")}</span>
        <span className="text-lg">{money(total)}</span>
      </div>
      {sinceLastSent !== null && (
        <p className="text-xs text-muted-foreground">
          {sinceLastSent === 0
            ? t("same")
            : t("since", { change: `${sinceLastSent > 0 ? "+" : "−"}${money(Math.abs(sinceLastSent))}`, last: money(lastSentTotal ?? 0) })}
        </p>
      )}
      {dirty && <p className="text-xs text-warning">{t("unsaved")}</p>}
    </SummaryCard>
  );
}
