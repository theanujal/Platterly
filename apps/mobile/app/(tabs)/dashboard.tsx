import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { OrderRow } from "@/components/order-row";
import { Button, Card, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Dashboard } from "@/lib/types";
import { useServerLabels } from "@/lib/use-server-labels";

/** The web dashboard's essentials for a phone. Caterly leaves out every section the role may not see, so each card shows only when its data came. */
export default function DashboardScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.dashboard");
  const labels = useServerLabels();
  const location = state.status === "signedIn" ? state.me.location.locationId : null;
  const query = useQuery({ queryKey: ["dashboard", location], queryFn: () => api.get<Dashboard>("/dashboard") });
  return (
    <QueryView query={query}>
      {(d) => (
        <>
          {d.orders ? (
            <View style={[styles.row, { alignItems: "stretch" }]}>
              <Tile label={t("activeOrders")} value={d.orders.active} />
              <Tile label={t("needsReview")} value={d.orders.needsReview} />
              <Tile label={t("awaitingApproval")} value={d.orders.awaitingApproval} />
              <Tile label={t("upcomingEvents")} value={d.orders.upcomingEvents} />
            </View>
          ) : null}
          {d.today ? <Today today={d.today} /> : null}
          {d.money ? <Money money={d.money} /> : null}
          {d.kitchenWorkload ? (
            <Card title={t("workload")}>
              {d.kitchenWorkload.length === 0 ? <Text style={styles.detail}>{t("workloadEmpty")}</Text> : null}
              {d.kitchenWorkload.map((m) => (
                <View key={m.mealType} style={styles.row}>
                  <Text style={styles.strong}>{labels.meal(m.mealType, m.meal)}</Text>
                  <Text style={styles.detail}>{t("guests", { count: m.guests })}</Text>
                </View>
              ))}
            </Card>
          ) : null}
          {d.inventory ? (
            <Card title={t("inventory")}>
              <Line label={t("lowStock")} value={d.inventory.lowStock} />
              <Line label={t("expiringSoon")} value={d.inventory.expiringSoon} />
              <Line label={t("expired")} value={d.inventory.expired} />
            </Card>
          ) : null}
          {Object.keys(d).length === 0 ? <Text style={styles.detail}>{t("nothing")}</Text> : null}
        </>
      )}
    </QueryView>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <View style={[styles.card, { flexBasis: "47%", flexGrow: 1 }]}>
      <Text style={styles.title}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.row}>
      <Text style={styles.detail}>{label}</Text>
      <Text style={styles.strong}>{value}</Text>
    </View>
  );
}

function Today({ today }: { today: NonNullable<Dashboard["today"]> }) {
  const t = useTranslations("mobile.dashboard");
  return (
    <Card title={t("today")}>
      {today.rows.length === 0 ? <Text style={styles.detail}>{t("todayEmpty")}</Text> : null}
      {today.rows.map((row) => (
        <OrderRow key={row.id} row={row} />
      ))}
      {today.count > today.rows.length ? <Text style={styles.label}>{t("todayMore", { count: today.count - today.rows.length })}</Text> : null}
    </Card>
  );
}

function Money({ money }: { money: NonNullable<Dashboard["money"]> }) {
  const t = useTranslations("mobile.dashboard");
  const format = useFormatter();
  const inr = (n: number) => format.number(n, { style: "currency", currency: "INR", maximumFractionDigits: 0 });
  return (
    <Card title={t("money")}>
      <Line label={t("outstanding")} value={inr(money.outstanding)} />
      <Text style={styles.label}>{t("outstandingOrders", { count: money.outstandingOrders })}</Text>
      <Line label={t("overdue")} value={inr(money.overdue.amount)} />
      <Text style={styles.label}>{t("overdueOrders", { count: money.overdue.count })}</Text>
      {money.overdue.count > 0 ? <Button label={t("seeOverdue")} onPress={() => router.push("/overdue-payments")} secondary /> : null}
    </Card>
  );
}
