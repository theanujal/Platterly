import { useQuery } from "@tanstack/react-query";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { ExpenseCard, Figure, GREEN, RED, useMoney } from "@/components/finance-bits";
import { Card, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { OrderExpenses } from "@/lib/types";

/**
 * The web order page's Expenses & profitability card, view only. The server decides who sees it (the full order page and expenses:view) and whether the
 * profit figures come (the profitability key); a refusal draws nothing, so the order page looks as it did.
 */
export function ExpensesCard({ orderId }: { orderId: string }) {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.finance");
  const { money, percent } = useMoney();
  const allowed = state.status === "signedIn" && state.me.can.finance;
  const query = useQuery({ queryKey: ["order-expenses", orderId], queryFn: () => api.get<OrderExpenses>(`/orders/${encodeURIComponent(orderId)}/expenses`), enabled: allowed });
  if (!allowed || !query.data) return null;
  const { profitability: p, expenses } = query.data;
  return (
    <Card title={t("cardTitle")}>
      {p ? (
        <>
          <Figure label={t("revenue")} value={money(p.revenue)} />
          <Figure label={t("costTotal")} value={money(p.totalCost)} />
          <Text style={[styles.strong, { color: p.profit < 0 ? RED : GREEN }]}>
            {p.profit < 0 ? t("loss") : t("profit")}: {money(p.profit)}
          </Text>
          <Figure label={t("margin")} value={percent(p.marginPercent)} />
          <Figure label={t("foodCost")} value={percent(p.foodCostPercent)} />
          {p.inventoryFoodCost > 0 ? <Text style={styles.label}>{t("inventoryFood", { amount: money(p.inventoryFoodCost) })}</Text> : null}
        </>
      ) : null}
      {expenses.length === 0 ? <Text style={styles.detail}>{t("noOrderExpenses")}</Text> : expenses.map((e) => <ExpenseCard key={e.id} row={e} />)}
    </Card>
  );
}
