import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useNow, useTranslations } from "use-intl";
import { notificationLine } from "../../../../packages/messages/notification-line";
import { useFormatter } from "@/lib/format";
import { Card, QueryView, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useAppLocale } from "@/lib/i18n";
import type { Inbox } from "@/lib/types";

/** The web bell's list. Tapping an alert marks it read and opens its order when it has one (links are web paths; the app mirrors /orders/[id]). */
export default function NotificationsScreen() {
  const { api } = useAuth();
  const t = useTranslations("mobile.notifications");
  const root = useTranslations();
  const locale = useAppLocale(); // the bare language: use-intl's own locale is "hi-IN"
  const format = useFormatter();
  const now = useNow({ updateInterval: 60_000 });
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["notifications"], queryFn: () => api.get<Inbox>("/notifications") });
  const read = useMutation({
    mutationFn: (id?: string) => api.post("/notifications/read", id ? { id } : {}),
    onSettled: () => client.invalidateQueries({ queryKey: ["notifications"] }),
  });
  return (
    <QueryView query={query}>
      {(inbox) => (
        <>
          {inbox.unread > 0 ? (
            <Pressable accessibilityRole="button" onPress={() => read.mutate(undefined)} disabled={read.isPending} style={[styles.link, { alignSelf: "flex-end" }]}>
              <Text style={styles.linkText}>{t("markAllRead")}</Text>
            </Pressable>
          ) : null}
          {inbox.items.length === 0 ? <Text style={styles.detail}>{t("empty")}</Text> : null}
          {inbox.items.map((item) => {
            // An old server sends no textKey: the stored English shows.
            const line = notificationLine(root as unknown as Parameters<typeof notificationLine>[0], locale, item);
            return (
            <Pressable key={item.id} accessibilityRole="button" accessibilityHint={item.read ? undefined : t("unread")} onPress={() => {
                if (!item.read) read.mutate(item.id);
                if (item.href?.startsWith("/orders/")) router.push(item.href as never);
              }}>
              <Card>
                <View style={styles.row}>
                  <Text style={[styles.strong, { flexShrink: 1 }]}>
                    {item.read ? "" : "● "}
                    {line.title}
                  </Text>
                  <Text style={styles.label}>{format.relativeTime(new Date(item.createdAt), now)}</Text>
                </View>
                {line.message ? <Text style={item.read ? styles.label : styles.detail}>{line.message}</Text> : null}
              </Card>
            </Pressable>
            );
          })}
        </>
      )}
    </QueryView>
  );
}
