import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Card, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { KitchenBoard, KitchenItem } from "@/lib/types";

/** The board's four stages, as on the web (Cancelled is not the kitchen's concern). */
const STAGES = ["PENDING", "IN_PREPARATION", "READY", "DELIVERED"] as const;

/** The web Kitchen Dashboard on a phone: one section per stage, nearest event first. Tapping a menu opens its prep sheet. */
export default function KitchenScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.kitchen");
  const stage = useTranslations("kitchenStage");
  const location = state.status === "signedIn" ? state.me.location.locationId : null;
  const query = useQuery({ queryKey: ["kitchen", location], queryFn: () => api.get<KitchenBoard>("/kitchen") });
  return (
    <QueryView query={query}>
      {(board) => (
        <>
          <Text style={styles.detail}>{t("window", { days: board.windowDays })}</Text>
          {board.items.length === 0 ? <Text style={styles.detail}>{t("empty")}</Text> : null}
          {board.items.length > 0
            ? STAGES.map((s) => {
                const items = board.items.filter((i) => i.stage === s);
                return (
                  <Card key={s} title={`${stage(s)} (${items.length})`}>
                    {items.length === 0 ? <Text style={styles.label}>{t("stageEmpty")}</Text> : null}
                    {items.map((item) => (
                      <Item key={item.id} item={item} />
                    ))}
                  </Card>
                );
              })
            : null}
        </>
      )}
    </QueryView>
  );
}

function Item({ item }: { item: KitchenItem }) {
  const t = useTranslations("mobile.kitchen");
  const format = useFormatter();
  const date = format.dateTime(new Date(item.date), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const facts = [item.orderNumber, item.eventTypeName, date, item.guests !== null ? t("guests", { count: item.guests }) : null, item.location].filter(Boolean).join(" · ");
  return (
    <Pressable accessibilityRole="link" onPress={() => router.push(`/kitchen-dashboard/${item.id}`)} style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2, minHeight: 44 }}>
      <Text style={styles.strong}>{item.customerName}</Text>
      <Text style={styles.detail}>{facts}</Text>
      {item.notes ? (
        <View>
          <Text style={styles.label} numberOfLines={2}>
            {item.notes}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
