import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Redirect, router, Stack } from "expo-router";
import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { RangeChips } from "@/components/range-chips";
import { ExpenseCard, Figure, GREEN, RED, Tiles, useMoney } from "@/components/finance-bits";
import { Card, Chips, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { rangeParams, type RangeQuery } from "@/lib/range";
import type { ExpenseList, ProfitabilityList, ProfitRow } from "@/lib/types";

const SORTS = ["newest", "profitHigh", "profitLow", "customer"] as const;
const KINDS = ["ALL", "ORDER", "COMPANY"] as const;

/**
 * The web Finance section, view only: Profitability (expenses:view and the profitability key) and the Expenses list (expenses:view). Someone without
 * the profitability key (e.g. Accounts) gets the server's 403 for it, so the switch hides and the screen shows Expenses.
 */
export default function FinanceScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.finance");
  const [view, setView] = useState<"profitability" | "expenses">("profitability");
  const [range, setRange] = useState<RangeQuery>({ range: "all" });
  const signedIn = state.status === "signedIn";
  const profit = useQuery({
    queryKey: ["finance", "profitability", rangeParams(range)],
    queryFn: () => api.get<ProfitabilityList>(`/finance/profitability?${rangeParams(range)}`),
    enabled: signedIn,
    placeholderData: keepPreviousData,
  });
  const noProfit = profit.error instanceof ApiError && profit.error.status === 403;
  const shown = noProfit ? "expenses" : view;
  const expenses = useQuery({ queryKey: ["finance", "expenses"], queryFn: () => api.get<ExpenseList>("/finance/expenses"), enabled: signedIn && shown === "expenses" });
  if (state.status === "loading") return <Loading />;
  if (!signedIn) return <Redirect href="/" />;
  const head = (
    <>
      <Text style={styles.detail}>{t("intro")}</Text>
      {noProfit ? null : <Chips label={t("view")} options={(["profitability", "expenses"] as const).map((id) => ({ id, label: t(id) }))} value={shown} onChange={(v) => setView(v as typeof view)} />}
    </>
  );
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("title"), headerBackTitle: "" }} />
      {shown === "profitability" ? (
        <QueryView query={profit}>
          {(data) => (
            <>
              {head}
              <RangeChips value={range} onChange={setRange} />
              <Profitability data={data} />
            </>
          )}
        </QueryView>
      ) : (
        <QueryView query={expenses}>
          {(data) => (
            <>
              {head}
              <Expenses data={data} />
            </>
          )}
        </QueryView>
      )}
    </>
  );
}

function Profitability({ data }: { data: ProfitabilityList }) {
  const t = useTranslations("mobile.finance");
  const { inr, percent, day } = useMoney();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<(typeof SORTS)[number]>("newest");
  const { totals, range } = data;
  const q = search.trim().toLowerCase();
  const rows = data.orders
    .filter((r) => !q || [r.orderNumber, r.customerName, r.eventTypeName, r.venue].some((v) => v?.toLowerCase().includes(q)))
    .sort((a, b) =>
      sort === "newest" ? b.eventDate.localeCompare(a.eventDate) : sort === "profitHigh" ? b.profit - a.profit : sort === "profitLow" ? a.profit - b.profit : a.customerName.localeCompare(b.customerName),
    );
  const ranged = range.from !== null || range.to !== null;
  return (
    <>
      <Text style={styles.detail}>{ranged && range.from && range.to ? t("rangeOrders", { from: day(range.from), to: day(range.to), count: data.orders.length }) : t("allOrders", { count: data.orders.length })}</Text>
      <Tiles
        tiles={[
          { label: t("revenueTotal"), value: inr(totals.revenue) },
          { label: t("costTotal"), value: inr(totals.cost) },
          { label: totals.profit < 0 ? t("loss") : t("profit"), value: inr(totals.profit), color: totals.profit < 0 ? RED : GREEN },
          { label: t("margin"), value: percent(totals.marginPercent) },
        ]}
      />
      <TextInput aria-label={t("searchOrders")} placeholder={t("searchOrders")} style={styles.input} value={search} onChangeText={setSearch} />
      <Chips label={t("sort")} options={SORTS.map((id) => ({ id, label: t(`sorts.${id}`) }))} value={sort} onChange={(v) => setSort(v as typeof sort)} />
      {data.orders.length === 0 ? <Text style={styles.detail}>{ranged ? t("noOrdersInRange") : t("noOrders")}</Text> : rows.length === 0 ? <Text style={styles.detail}>{t("noMatch")}</Text> : null}
      {rows.map((r) => (
        <ProfitCard key={r.orderId} row={r} open={data.can.openOrders} />
      ))}
    </>
  );
}

function ProfitCard({ row, open }: { row: ProfitRow; open: boolean }) {
  const t = useTranslations("mobile.finance");
  const { inr, percent, day } = useMoney();
  const body = (
    <Card>
      <View style={styles.row}>
        <Text style={[styles.strong, { color: "#c2410c" }]}>{row.orderNumber ?? "—"}</Text>
        <Text style={styles.label}>{t("expenseCount", { count: row.expenseCount })}</Text>
      </View>
      <Text style={styles.strong}>{row.customerName}</Text>
      <Text style={styles.detail}>{[day(row.eventDate), row.eventTypeName].filter(Boolean).join(" · ")}</Text>
      {row.venue ? <Text style={styles.detail}>{row.venue}</Text> : null}
      <Figure label={t("revenue")} value={inr(row.revenue)} />
      <Figure label={t("cost")} value={inr(row.totalCost)} />
      <Figure label={t("foodCost")} value={percent(row.foodCostPercent)} />
      <View style={styles.row}>
        <Text style={[styles.strong, { color: row.profit < 0 ? RED : GREEN }]}>
          {row.profit < 0 ? t("loss") : t("profit")}: {inr(row.profit)}
        </Text>
        <Text style={styles.strong}>{t("marginValue", { margin: percent(row.marginPercent) })}</Text>
      </View>
    </Card>
  );
  return open ? (
    <Pressable accessibilityRole="link" aria-label={row.orderNumber ?? row.customerName} onPress={() => router.push(`/orders/${row.orderId}`)}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

function Expenses({ data }: { data: ExpenseList }) {
  const t = useTranslations("mobile.finance");
  const { inr } = useMoney();
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("ALL");
  const q = search.trim().toLowerCase();
  const rows = data.expenses.filter((r) => {
    if (kind === "ORDER" && !r.orderId) return false;
    if (kind === "COMPANY" && r.orderId) return false;
    const order = r.orderNumber ? `${r.orderNumber} ${r.customerName ?? ""}` : null;
    return !q || [r.categoryLabel, r.supplierName, r.notes, order].some((v) => v?.toLowerCase().includes(q));
  });
  return (
    <>
      <Text style={styles.detail}>{t("onWeb")}</Text>
      <Tiles
        tiles={[
          { label: t("orderExpenses"), value: inr(data.totals.order) },
          { label: t("companyExpenses"), value: inr(data.totals.company) },
          { label: t("allExpenses"), value: inr(data.totals.all) },
        ]}
      />
      <Chips label={t("kind")} options={KINDS.map((id) => ({ id, label: t(`kinds.${id}`) }))} value={kind} onChange={(v) => setKind(v as typeof kind)} />
      <TextInput aria-label={t("searchExpenses")} placeholder={t("searchExpenses")} style={styles.input} value={search} onChangeText={setSearch} />
      {data.expenses.length === 0 ? <Text style={styles.detail}>{t("noExpenses")}</Text> : rows.length === 0 ? <Text style={styles.detail}>{t("noMatch")}</Text> : null}
      {rows.map((r) => (
        <ExpenseCard key={r.id} row={r} />
      ))}
    </>
  );
}

