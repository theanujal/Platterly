import { useMutation, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth, useKitchenCountry } from "@/lib/auth";
import { onlinePaymentsIn } from "@/lib/payment-methods";
import type { OrderDetail, PaymentRow } from "@/lib/types";

/** Everything a payment change can move: the order, the lists that show its balance, the dashboard's money and the overdue list. */
export const PAYMENT_QUERIES = ["order", "orders", "dashboard", "overdue-payments"];

/** The order's payments panel (web: `invoices/_components/payments-panel.tsx`): the payments, Record payment, Payment link, and Confirm/Reject for a customer's UPI claim. */
export function PaymentsCard({ orderId, payments }: { orderId: string; payments: NonNullable<OrderDetail["payments"]> }) {
  const t = useTranslations("mobile.payments");
  // No pay links abroad (W8).
  const links = onlinePaymentsIn(useKitchenCountry());
  return (
    <Card title={t("title")}>
      {payments.rows.length === 0 ? <Text style={styles.detail}>{t("none")}</Text> : null}
      {payments.rows.map((p) => (
        <Payment key={p.id} payment={p} canManage={payments.can.manage} />
      ))}
      {payments.can.record && payments.recordBlocked ? <Text style={styles.warn}>{t("blocked")}</Text> : null}
      {payments.can.record && !payments.recordBlocked ? (
        <>
          <Button label={t("record")} onPress={() => router.push(`/record-payment/${orderId}`)} />
          {links ? <Button label={t("link")} onPress={() => router.push(`/payment-link/${orderId}`)} secondary /> : null}
        </>
      ) : null}
    </Card>
  );
}

function Payment({ payment, canManage }: { payment: PaymentRow; canManage: boolean }) {
  const t = useTranslations("mobile.payments");
  const type = useTranslations("paymentType");
  const method = useTranslations("paymentMethod");
  const common = useTranslations("mobile.common");
  const format = useFormatter();
  const { api } = useAuth();
  const client = useQueryClient();
  const [armed, setArmed] = useState(false);
  const decide = useMutation({
    mutationFn: (action: "confirm" | "reject") => api.post(`/payments/${encodeURIComponent(payment.id)}/${action}`, {}),
    onSuccess: () => Promise.all(PAYMENT_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
  const date = format.dateTime(new Date(payment.receivedAt), { day: "numeric", month: "short", year: "numeric" });
  const facts = [type(payment.type), method(payment.method), date, payment.reference ? t("reference", { reference: payment.reference }) : null, payment.receiptNumber ? t("receipt", { number: payment.receiptNumber }) : null];
  const waiting = payment.status === "PENDING" && payment.source === "UPI_QR";
  return (
    <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2 }} testID="payment-row">
      <View style={styles.row}>
        <Text style={styles.strong}>{format.money(payment.amount)}</Text>
        <Text style={payment.status === "CONFIRMED" ? styles.label : payment.status === "PENDING" ? styles.warn : styles.error}>{t(`status.${payment.status}`)}</Text>
      </View>
      <Text style={styles.detail}>{facts.filter(Boolean).join(" · ")}</Text>
      <Text style={styles.label}>{t(`source.${payment.source}`)}</Text>
      {waiting && canManage ? (
        <View style={[styles.row, { justifyContent: "flex-start" }]}>
          <Button label={decide.isPending ? t("working") : t("confirm")} onPress={() => decide.mutate("confirm")} disabled={decide.isPending} />
          {/* Rejecting can't be undone, so it takes a second tap. */}
          <Button label={armed ? t("rejectAgain") : t("reject")} onPress={() => (armed ? decide.mutate("reject") : setArmed(true))} disabled={decide.isPending} secondary />
        </View>
      ) : null}
      {decide.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {decide.error instanceof ApiError ? decide.error.message : common("cantReach")}
        </Text>
      ) : null}
    </View>
  );
}
