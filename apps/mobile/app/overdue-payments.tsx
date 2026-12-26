import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack, router } from "expo-router";
import { Linking, Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, Loading, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { OverdueList, OverdueRow } from "@/lib/types";

/** Finished events still owing money, longest overdue first (web path /overdue-payments, same checks). */
export default function OverduePaymentsScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.payments");
  const location = state.status === "signedIn" ? state.me.location.locationId : null;
  const query = useQuery({ queryKey: ["overdue-payments", location], queryFn: () => api.get<OverdueList>("/overdue-payments"), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("overdueTitle"), headerBackTitle: "" }} />
      <QueryView query={query}>
        {(list) => (list.rows.length === 0 ? <Text style={styles.detail}>{t("overdueEmpty")}</Text> : list.rows.map((row) => <Overdue key={row.id} row={row} can={list.can} />))}
      </QueryView>
    </>
  );
}

function Overdue({ row, can }: { row: OverdueRow; can: OverdueList["can"] }) {
  const t = useTranslations("mobile.payments");
  const format = useFormatter();
  const money = (n: number) => format.money(n, 0);
  // Event dates are calendar days stored as UTC midnight.
  const ended = format.dateTime(new Date(row.eventEndDate), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return (
    <Card>
      <View style={styles.row}>
        <Text style={[styles.strong, { color: "#c2410c" }]}>{row.orderNumber ?? ""}</Text>
        <Text style={styles.error}>{t("daysOverdue", { count: row.daysOverdue })}</Text>
      </View>
      <Text style={styles.title}>{row.customer.name}</Text>
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${row.customer.phone}`)} style={[styles.link, { alignItems: "flex-start" }]}>
        <Text style={[styles.linkText, { color: "#c2410c", fontSize: 16 }]}>{t("call", { phone: row.customer.phone })}</Text>
      </Pressable>
      <Text style={styles.detail}>{[ended, row.eventTypeName, row.venue].filter(Boolean).join(" · ")}</Text>
      <View style={styles.row}>
        <Text style={styles.label}>{t("total")}</Text>
        <Text style={styles.strong}>{money(row.total)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{t("paid")}</Text>
        <Text style={styles.strong}>{money(row.paid)}</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{t("balanceDue")}</Text>
        <Text style={[styles.title, { color: "#dc2626" }]}>{money(row.balance)}</Text>
      </View>
      {can.record ? <Button label={t("record")} onPress={() => router.push(`/record-payment/${row.id}`)} /> : null}
      {can.openOrders ? <Button label={t("openOrder")} onPress={() => router.push(`/orders/${row.id}`)} secondary /> : null}
    </Card>
  );
}
