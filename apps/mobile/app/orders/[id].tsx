import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { Linking, Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { ExpensesCard } from "@/components/expenses-card";
import { PaymentsCard } from "@/components/payments-card";
import { PdfButton } from "@/components/pdf-button";
import { StaffButton } from "@/components/staff-button";
import { Card, Loading, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { calendarDay } from "@/lib/dates";
import { orderMoney } from "@/lib/order-money";
import type { OrderDetail } from "@/lib/types";

/** One order, read-only (web path /orders/[id], so a notification's link opens it as is). Caterly sends only what the role may see. */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.order");
  const query = useQuery({ queryKey: ["order", id], queryFn: () => api.get<OrderDetail>(`/orders/${encodeURIComponent(id)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.orderNumber ?? t("title"), headerBackTitle: "" }} />
      <QueryView query={query}>{(order) => <Order order={order} />}</QueryView>
    </>
  );
}

function Order({ order }: { order: OrderDetail }) {
  const t = useTranslations("mobile.order");
  const status = useTranslations("orderStatus");
  const paid = useTranslations("paymentStatus");
  const approval = useTranslations("menuApprovalStatus");
  const stage = useTranslations("kitchenStage");
  const meal = useTranslations("mealType");
  const documents = useTranslations("mobile.documents");
  const format = useFormatter();
  // Event and meal dates are calendar days stored as UTC midnight.
  const day = (iso: string) => calendarDay(format, iso);
  const { show: money, tax } = orderMoney(order.money, format.money);
  const dates = order.eventStartDate === order.eventEndDate ? day(order.eventStartDate) : `${day(order.eventStartDate)} – ${day(order.eventEndDate)}`;
  return (
    <>
      <Card>
        <Text style={styles.title}>{order.customer.name}</Text>
        <Text style={styles.detail}>{status(order.status as never)}</Text>
        {order.customer.phone ? (
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${order.customer.phone}`)} style={[styles.link, { alignItems: "flex-start" }]}>
            <Text style={[styles.linkText, { color: "#c2410c", fontSize: 16 }]}>{t("call", { phone: order.customer.phone })}</Text>
          </Pressable>
        ) : null}
        {order.customer.email ? <Text style={styles.detail}>{order.customer.email}</Text> : null}
      </Card>
      <Card title={t("event")}>
        <Field label={t("eventType")} value={order.eventTypeName} />
        <Field label={t("dates")} value={dates} />
        <Field label={t("venue")} value={order.venue} />
        <Field label={t("address")} value={order.eventAddress} />
        {order.location !== undefined ? <Field label={t("location")} value={order.location} /> : null}
        <StaffButton eventId={order.eventId} />
      </Card>
      <Card title={t("guests")}>
        <Field label={t("guestsTotal")} value={String(order.guests.total)} />
        {order.guests.adults ? <Field label={t("adults")} value={String(order.guests.adults)} /> : null}
        {order.guests.below5 ? <Field label={t("below5")} value={String(order.guests.below5)} /> : null}
        {order.guests.from5to10 ? <Field label={t("from5to10")} value={String(order.guests.from5to10)} /> : null}
      </Card>
      <Card title={t("meals")}>
        {order.meals.length === 0 ? <Text style={styles.detail}>{t("noMeals")}</Text> : null}
        {order.meals.map((m, i) => (
          <Field key={`${m.date}-${m.mealType}-${i}`} label={`${day(m.date)} · ${meal(m.mealType as never)}`} value={m.menuName ?? t("noMenu")} />
        ))}
      </Card>
      <Card title={t("menuApproval")}>
        <Field label={t("approvalStatus")} value={order.menuApproval ? approval(order.menuApproval.status as never) : t("notStarted")} />
        {order.menuApproval?.status === "FINAL_LOCKED" ? <Field label={t("kitchenStage")} value={stage(order.menuApproval.kitchenStage as never)} /> : null}
      </Card>
      {order.money ? (
        <Card title={t("money")}>
          {tax.map((line) => <Field key={line.label} label={line.label} value={line.value} />)}
          {order.money.total !== undefined ? <Field label={t("total")} value={money(order.money.total)} /> : null}
          {order.money.advance !== undefined ? <Field label={t("advance")} value={money(order.money.advance)} /> : null}
          {order.money.balance !== undefined ? <Field label={t("balance")} value={money(order.money.balance)} /> : null}
          {order.money.paymentStatus ? <Field label={t("paymentStatus")} value={paid(order.money.paymentStatus as never)} /> : null}
          {order.invoice ? <PdfButton path={`/invoices/${encodeURIComponent(order.invoice.id)}/pdf`} filename={order.invoice.number} label={documents("invoice", { number: order.invoice.number })} /> : null}
        </Card>
      ) : null}
      {order.payments ? <PaymentsCard orderId={order.id} payments={order.payments} /> : null}
      <ExpensesCard orderId={order.id} />
    </>
  );
}

/** A label and its value; nothing at all when there is no value. */
function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={[styles.row, { alignItems: "flex-start" }]}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.detail, { flexShrink: 1, textAlign: "right", color: "#0f172a" }]}>{value}</Text>
    </View>
  );
}
