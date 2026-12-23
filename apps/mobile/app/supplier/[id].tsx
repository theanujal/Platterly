import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, Choices, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth, useKitchenZone } from "@/lib/auth";
import { today } from "@/lib/dates";
import { PURCHASING_QUERIES } from "@/lib/purchasing";
import type { PaymentRow, SupplierMoney } from "@/lib/types";

const METHODS: PaymentRow["method"][] = ["UPI", "CASH", "BANK_TRANSFER", "NET_BANKING", "CARD"];

/** A supplier's money, as the web's supplier page: outstanding balance, payments, Record payment and Delete. Needs the supplierCosts key. */
export default function SupplierScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.purchasing");
  const query = useQuery({ queryKey: ["supplier", id], queryFn: () => api.get<SupplierMoney>(`/suppliers/${encodeURIComponent(id)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.supplier.name ?? t("supplierMoney"), headerBackTitle: "" }} />
      <QueryView query={query}>{(money) => <Money money={money} />}</QueryView>
    </>
  );
}

function Money({ money }: { money: SupplierMoney }) {
  const t = useTranslations("mobile.purchasing");
  const method = useTranslations("paymentMethod");
  const common = useTranslations("mobile.common");
  const format = useFormatter();
  const inr = (n: number) => format.number(n, { style: "currency", currency: "INR", maximumFractionDigits: 2 });
  const { api } = useAuth();
  const client = useQueryClient();
  const [amount, setAmount] = useState("");
  const zone = useKitchenZone();
  const [paidAt, setPaidAt] = useState(() => today(zone));
  const [how, setHow] = useState<PaymentRow["method"]>("UPI");
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<string | null>(null);
  const refresh = () => Promise.all(PURCHASING_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })));
  const record = useMutation({
    mutationFn: () => api.post(`/suppliers/${encodeURIComponent(money.supplier.id)}/payments`, { amount: Number(amount), paidAt, method: how, note }),
    onSuccess: async () => {
      setAmount("");
      setNote("");
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (paymentId: string) => api.delete(`/supplier-payments/${encodeURIComponent(paymentId)}`),
    onSuccess: async () => {
      setAsking(null);
      await refresh();
    },
  });
  const failed = (e: unknown) => (
    <Text style={styles.error} accessibilityRole="alert">
      {e instanceof ApiError ? e.message : common("cantReach")}
    </Text>
  );
  return (
    <>
      <Card>
        <Text style={styles.title}>{t("outstanding", { amount: inr(money.balance.outstanding) })}</Text>
        <Text style={styles.detail}>{t("receivedPaid", { received: inr(money.balance.received), paid: inr(money.balance.paid) })}</Text>
      </Card>
      {money.can.record ? (
        <Card title={t("recordTitle")}>
          <Text style={styles.label}>{t("amount")}</Text>
          <TextInput aria-label={t("amount")} style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" inputMode="decimal" />
          <Text style={styles.label}>{t("paidOn")}</Text>
          <TextInput aria-label={t("paidOn")} style={styles.input} value={paidAt} onChangeText={setPaidAt} inputMode="numeric" maxLength={10} />
          <Choices label={t("method")} value={how} onChange={setHow} options={METHODS.map((m) => ({ value: m, label: method(m) }))} />
          <Text style={styles.label}>{t("note")}</Text>
          <TextInput aria-label={t("note")} style={styles.input} value={note} onChangeText={setNote} maxLength={500} />
          {record.isError ? failed(record.error) : null}
          <Button label={record.isPending ? t("working") : t("record")} onPress={() => record.mutate()} disabled={record.isPending} />
        </Card>
      ) : null}
      <Card title={t("paymentsTitle")}>
        {money.payments.length === 0 ? <Text style={styles.detail}>{t("noPayments")}</Text> : null}
        {money.payments.map((p) => (
          <View key={p.id} testID="supplier-payment" style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2 }}>
            <View style={styles.row}>
              <Text style={styles.strong}>{inr(p.amount)}</Text>
              <Text style={styles.label}>{format.dateTime(new Date(p.paidAt), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</Text>
            </View>
            <Text style={styles.detail}>{[p.method ? method(p.method) : null, p.note].filter(Boolean).join(" · ")}</Text>
            {money.can.delete && asking !== p.id ? <Button label={t("deletePayment")} onPress={() => setAsking(p.id)} secondary /> : null}
            {asking === p.id ? (
              <View style={styles.banner} accessibilityRole="alert">
                <Text style={styles.bannerText}>{t("deletePaymentQuestion", { amount: inr(p.amount) })}</Text>
                <Button label={remove.isPending ? t("working") : t("deletePayment")} onPress={() => remove.mutate(p.id)} disabled={remove.isPending} />
                <Button label={t("goBack")} onPress={() => setAsking(null)} disabled={remove.isPending} secondary />
                {remove.isError ? failed(remove.error) : null}
              </View>
            ) : null}
          </View>
        ))}
      </Card>
    </>
  );
}
