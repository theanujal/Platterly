import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useFormatter, useTranslations } from "use-intl";
import { PAYMENT_QUERIES } from "@/components/payments-card";
import { Button, Card, Choices, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { OrderDetail, PaymentRow } from "@/lib/types";

const TYPES: PaymentRow["type"][] = ["ADVANCE", "PARTIAL", "FINAL"];
const METHODS: PaymentRow["method"][] = ["UPI", "CASH", "CARD", "NET_BANKING", "BANK_TRANSFER"];

/** Today on the phone's calendar, as the web form's date field gives it (YYYY-MM-DD). */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Record a payment the team took (web: the Record Payment dialog). Opened from the order page or the overdue list; Caterly checks everything again. */
export default function RecordPaymentScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.payments");
  const query = useQuery({ queryKey: ["order", orderId], queryFn: () => api.get<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("recordTitle"), headerBackTitle: "" }} />
      <QueryView query={query}>{(order) => <Form order={order} />}</QueryView>
    </>
  );
}

function Form({ order }: { order: OrderDetail }) {
  const t = useTranslations("mobile.payments");
  const type = useTranslations("paymentType");
  const method = useTranslations("paymentMethod");
  const common = useTranslations("mobile.common");
  const format = useFormatter();
  const { api } = useAuth();
  const client = useQueryClient();
  const balance = order.money?.balance ?? 0;
  const [amount, setAmount] = useState(String(balance));
  const [kind, setKind] = useState<PaymentRow["type"]>((order.money?.advance ?? 0) > 0 ? "FINAL" : "ADVANCE");
  const [how, setHow] = useState<PaymentRow["method"]>("UPI");
  const [receivedAt, setReceivedAt] = useState(today());
  const [reference, setReference] = useState("");
  const save = useMutation({
    mutationFn: (sendReceipt: boolean) =>
      api.post<{ message: string }>(`/orders/${encodeURIComponent(order.id)}/payments`, { amount: Number(amount), type: kind, method: how, receivedAt, reference, sendReceipt }),
    onSuccess: async () => {
      await Promise.all(PAYMENT_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })));
      router.back();
    },
  });
  return (
    <Card title={[order.orderNumber, order.customer.name].filter(Boolean).join(" · ")}>
      <Text style={styles.strong}>{t("balanceNow", { amount: format.number(balance, { style: "currency", currency: "INR", maximumFractionDigits: 2 }) })}</Text>
      <Text style={styles.label} nativeID="amount-label">
        {t("amount")}
      </Text>
      <TextInput accessibilityLabelledBy="amount-label" aria-label={t("amount")} style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" inputMode="decimal" />
      <Choices label={t("type")} value={kind} onChange={setKind} options={TYPES.map((v) => ({ value: v, label: type(v) }))} />
      <Choices label={t("method")} value={how} onChange={setHow} options={METHODS.map((v) => ({ value: v, label: method(v) }))} />
      <View style={{ gap: 8, marginTop: 8 }}>
        <Text style={styles.label}>{t("receivedOn")}</Text>
        <TextInput aria-label={t("receivedOn")} style={styles.input} value={receivedAt} onChangeText={setReceivedAt} inputMode="numeric" maxLength={10} />
        <Text style={styles.label}>{t("referenceLabel")}</Text>
        <TextInput aria-label={t("referenceLabel")} style={styles.input} value={reference} onChangeText={setReference} />
      </View>
      {save.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {save.error instanceof ApiError ? save.error.message : common("cantReach")}
        </Text>
      ) : null}
      <Button label={save.isPending ? t("working") : t("save")} onPress={() => save.mutate(false)} disabled={save.isPending} />
      <Button label={t("saveAndSend")} onPress={() => save.mutate(true)} disabled={save.isPending} secondary />
    </Card>
  );
}
