import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { styles } from "@/components/ui";
import type { DashboardOrderRow } from "@/lib/types";

/** One order in a list (dashboard, Orders tab). Tapping opens the order. Amount and payment status show only when Caterly sent them. */
export function OrderRow({ row }: { row: DashboardOrderRow }) {
  const t = useTranslations("mobile.orders");
  const status = useTranslations("orderStatus");
  const paid = useTranslations("paymentStatus");
  const format = useFormatter();
  const date = format.dateTime(new Date(row.eventStartDate), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const facts = [row.orderNumber, row.eventTypeName, date, row.guests !== null ? t("guests", { count: row.guests }) : null].filter(Boolean).join(" · ");
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/orders/${row.id}`)} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2, minHeight: 44 }}>
      <View style={styles.row}>
        <Text style={[styles.strong, { flexShrink: 1 }]}>{row.customerName}</Text>
        {row.total !== undefined ? <Text style={styles.strong}>{format.number(row.total, { style: "currency", currency: "INR", maximumFractionDigits: 0 })}</Text> : null}
      </View>
      <Text style={styles.detail}>{facts}</Text>
      <Text style={styles.label}>{[status(row.status as never), row.paymentStatus ? paid(row.paymentStatus as never) : null].filter(Boolean).join(" · ")}</Text>
    </Pressable>
  );
}
