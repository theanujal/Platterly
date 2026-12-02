import { useMutation, useQuery } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Image, Share, Text, TextInput } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, Choices, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { OrderDetail, PaymentLink } from "@/lib/types";

type Kind = "ADVANCE" | "BALANCE" | "CUSTOM";

/** The text sent to the customer stays English whatever the staff member's app language, like the customer emails (Sharath, 2026-12-02). */
const shareMessage = (amount: number, order: string, url: string) =>
  `Please pay ${new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(amount)} for your order ${order}: ${url}`;

/**
 * Make a payment link (web: the Create Payment Link dialog) and show it as a QR for the customer to scan off this phone, or share it (WhatsApp, …)
 * through the phone's share sheet. The customer pays the kitchen's own account on Caterly's /pay page.
 */
export default function PaymentLinkScreen() {
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.payments");
  const query = useQuery({ queryKey: ["order", orderId], queryFn: () => api.get<OrderDetail>(`/orders/${encodeURIComponent(orderId)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("linkTitle"), headerBackTitle: "" }} />
      <QueryView query={query}>{(order) => <LinkForm order={order} />}</QueryView>
    </>
  );
}

function LinkForm({ order }: { order: OrderDetail }) {
  const t = useTranslations("mobile.payments");
  const common = useTranslations("mobile.common");
  const format = useFormatter();
  const { api } = useAuth();
  const inr = (n: number) => format.number(n, { style: "currency", currency: "INR", maximumFractionDigits: 2 });
  const [kind, setKind] = useState<Kind>("ADVANCE");
  const [custom, setCustom] = useState("");
  const create = useMutation({
    mutationFn: () => api.post<PaymentLink>(`/orders/${encodeURIComponent(order.id)}/payment-link`, { kind, ...(kind === "CUSTOM" ? { amount: Number(custom) } : {}) }),
  });
  const title = [order.orderNumber, order.customer.name].filter(Boolean).join(" · ");

  if (create.data) {
    const link = create.data;
    return (
      <Card title={title}>
        <Text style={styles.strong}>{t("scan", { amount: inr(link.amount) })}</Text>
        <Image source={{ uri: link.qr }} accessibilityLabel={t("linkTitle")} style={{ width: 260, height: 260, alignSelf: "center" }} testID="payment-qr" />
        <Text selectable style={[styles.detail, { fontFamily: "monospace", fontSize: 13 }]} testID="payment-link-url">
          {link.url}
        </Text>
        <Button label={t("share")} onPress={() => void Share.share({ message: shareMessage(link.amount, order.orderNumber ?? "", link.url) }).catch(() => undefined)} />
        <Button label={t("another")} onPress={() => create.reset()} secondary />
      </Card>
    );
  }

  return (
    <Card title={title}>
      <Choices
        label={t("linkFor")}
        value={kind}
        onChange={setKind}
        options={[
          { value: "ADVANCE", label: t("advance"), hint: t("advanceHint") },
          { value: "BALANCE", label: t("balance"), hint: t("balanceHint", { amount: inr(order.money?.balance ?? 0) }) },
          { value: "CUSTOM", label: t("custom"), hint: t("customHint") },
        ]}
      />
      {kind === "CUSTOM" ? <TextInput aria-label={t("amount")} placeholder={t("amount")} style={styles.input} value={custom} onChangeText={setCustom} keyboardType="decimal-pad" inputMode="decimal" /> : null}
      {create.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {create.error instanceof ApiError ? create.error.message : common("cantReach")}
        </Text>
      ) : null}
      <Button label={create.isPending ? t("working") : t("create")} onPress={() => create.mutate()} disabled={create.isPending} />
    </Card>
  );
}
