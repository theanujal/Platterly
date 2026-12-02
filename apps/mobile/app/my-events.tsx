import { useQuery } from "@tanstack/react-query";
import { Redirect, Stack } from "expo-router";
import { Text } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Card, Loading, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { MyEvent } from "@/lib/types";

/** "My events" (#136): the upcoming orders the signed-in team member has been picked for, with the meals and their duty. */
export default function MyEventsScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.staffing");
  const query = useQuery({ queryKey: ["my-events"], queryFn: () => api.get<{ events: MyEvent[] }>("/staffing/mine"), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: t("myEvents"), headerBackTitle: "" }} />
      <QueryView query={query}>{({ events }) => (events.length === 0 ? <Text style={styles.detail}>{t("myEventsEmpty")}</Text> : events.map((e) => <Event key={e.eventId} event={e} />))}</QueryView>
    </>
  );
}

function Event({ event }: { event: MyEvent }) {
  const t = useTranslations("mobile.staffing");
  const duty = useTranslations("staffDuty");
  const meal = useTranslations("mealType");
  const format = useFormatter();
  // Calendar days stored as UTC midnight.
  const day = (iso: string) => format.dateTime(new Date(iso), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const meals = event.meals.length ? event.meals.map((m) => `${day(`${m.date}T00:00:00Z`)} ${meal(m.mealType as never)}`).join(", ") : day(event.startDate);
  return (
    <Card>
      <Text style={[styles.strong, { color: "#c2410c" }]}>{event.orderNumber ?? ""}</Text>
      <Text style={styles.title}>{event.customerName}</Text>
      <Text style={styles.detail}>{meals}</Text>
      <Text style={styles.detail}>{[event.venue, event.location].filter(Boolean).join(" · ")}</Text>
      <Text style={styles.strong}>{t("as", { duty: duty.has(event.duty as never) ? duty(event.duty as never) : event.duty })}</Text>
    </Card>
  );
}
