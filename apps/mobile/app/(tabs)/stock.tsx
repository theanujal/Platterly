import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { PoList, PoRow, PoStatus, StockAlert, StockAlerts } from "@/lib/types";

const STATUSES: PoStatus[] = ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"];

/** Stock: the inventory page's alerts for the active location, then the web's Stock & Supplies list (purchase orders) with its status filter. */
export default function StockScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.stock");
  const poStatus = useTranslations("poStatus");
  const [status, setStatus] = useState<PoStatus | null>(null);
  const location = state.status === "signedIn" ? state.me.location.locationId : null;
  const query = useQuery({
    queryKey: ["stock", location, status],
    queryFn: async () => {
      const [alerts, list] = await Promise.all([api.get<StockAlerts>("/stock-alerts"), api.get<PoList>(`/purchasing${status ? `?status=${status}` : ""}`)]);
      return { alerts, list };
    },
  });
  return (
    <QueryView query={query}>
      {({ alerts, list }) => (
        <>
          <Card title={t("alertsTitle")}>
            {alerts.items.length === 0 ? <Text style={styles.detail}>{t("noAlerts")}</Text> : alerts.items.map((a) => <Alert key={a.id} alert={a} />)}
          </Card>
          {list.can.create ? (
            <View>
              <Button label={t("newOrder")} onPress={() => router.push("/purchasing/form")} />
              {alerts.items.some((a) => a.level) ? <Button label={t("reorder")} onPress={() => router.push("/purchasing/form?from=low-stock")} secondary /> : null}
            </View>
          ) : null}
          <Card title={t("ordersTitle")}>
            <View accessibilityRole="radiogroup" aria-label={t("status")} style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {[null, ...STATUSES].map((s) => {
                const selected = s === status;
                return (
                  <Pressable key={s ?? "all"} accessibilityRole="radio" aria-checked={selected} onPress={() => setStatus(s)} style={[styles.choice, selected && styles.choiceSelected]}>
                    <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{s ? poStatus(s) : t("all")}</Text>
                  </Pressable>
                );
              })}
            </View>
            {list.orders.length === 0 ? <Text style={styles.detail}>{t("noOrders")}</Text> : list.orders.map((po) => <Order key={po.id} po={po} />)}
          </Card>
        </>
      )}
    </QueryView>
  );
}

function Alert({ alert }: { alert: StockAlert }) {
  const t = useTranslations("mobile.stock");
  const format = useFormatter();
  const lines = [
    alert.expiry === "expired" ? t("expired") : null,
    alert.level === "out" ? t("out") : null,
    alert.level === "low" ? t("low", { stock: alert.stock, unit: alert.unit, threshold: alert.threshold ?? 0 }) : null,
    alert.expiry === "soon" && alert.earliestExpiry ? t("soon", { date: format.dateTime(new Date(alert.earliestExpiry), { day: "numeric", month: "short", timeZone: "UTC" }) }) : null,
  ].filter(Boolean);
  const urgent = alert.expiry === "expired" || alert.level === "out";
  return (
    <View testID="stock-alert" style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2 }}>
      <Text style={styles.strong}>{alert.name}</Text>
      {lines.map((l) => (
        <Text key={l} style={urgent ? styles.error : styles.warn}>
          {l}
        </Text>
      ))}
    </View>
  );
}

function Order({ po }: { po: PoRow }) {
  const t = useTranslations("mobile.stock");
  const poStatus = useTranslations("poStatus");
  const format = useFormatter();
  const inr = (n: number) => format.number(n, { style: "currency", currency: "INR", maximumFractionDigits: 2 });
  const value = po.value === undefined ? null : po.value === null ? t("notPriced") : po.value.kind === "ordered" ? inr(po.value.amount) : t("receivedSoFar", { amount: inr(po.value.amount) });
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/purchasing/${po.id}`)} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2, minHeight: 44 }}>
      <View style={styles.row}>
        <Text style={[styles.strong, { color: "#c2410c" }]}>{po.number}</Text>
        <Text style={styles.label}>{poStatus(po.status)}</Text>
      </View>
      <Text style={styles.detail}>{[po.supplierName, t("items", { count: po.itemCount })].join(" · ")}</Text>
      {value ? <Text style={styles.strong}>{value}</Text> : null}
    </Pressable>
  );
}
