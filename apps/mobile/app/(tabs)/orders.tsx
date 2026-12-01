import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { OrderRow } from "@/components/order-row";
import { StaleBanner, styles } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { OrdersPage } from "@/lib/types";

const WHEN = ["upcoming", "past", "all"] as const;
const STATUSES = ["PENDING_REVIEW", "AWAITING_CUSTOMER_APPROVAL", "APPROVED", "SENT_TO_KITCHEN", "COMPLETED", "CANCELLED"] as const;

/** The web Orders list for a phone: search, upcoming / past, status, 25 at a time with more loaded on scroll. */
export default function OrdersScreen() {
  const { state, api } = useAuth();
  const t = useTranslations("mobile.orders");
  const statusLabel = useTranslations("orderStatus");
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [when, setWhen] = useState<(typeof WHEN)[number]>("upcoming");
  const [status, setStatus] = useState<string | null>(null);
  const location = state.status === "signedIn" ? state.me.location.locationId : null;
  const query = useInfiniteQuery({
    queryKey: ["orders", location, search, when, status],
    initialPageParam: 1,
    queryFn: ({ pageParam }) => {
      const params = new URLSearchParams({ page: String(pageParam), ...(search ? { search } : {}), ...(when !== "all" ? { when } : {}), ...(status ? { status } : {}) });
      return api.get<OrdersPage>(`/orders?${params}`);
    },
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
  });
  const rows = query.data?.pages.flatMap((p) => p.orders) ?? [];

  const header = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      <TextInput aria-label={t("search")} placeholder={t("searchHint")} placeholderTextColor="#64748b" style={styles.input} value={draft} onChangeText={setDraft} onSubmitEditing={() => setSearch(draft.trim())} returnKeyType="search" autoCapitalize="none" clearButtonMode="while-editing" />
      <Chips options={WHEN.map((w) => ({ id: w, label: t(`when.${w}`) }))} value={when} onChange={(v) => setWhen(v as (typeof WHEN)[number])} label={t("whenLabel")} />
      <Chips options={[{ id: "", label: t("allStatuses") }, ...STATUSES.map((s) => ({ id: s, label: statusLabel(s) }))]} value={status ?? ""} onChange={(v) => setStatus(v || null)} label={t("statusLabel")} />
      <StaleBanner query={query} />
    </View>
  );

  return (
    <FlatList
      style={styles.page}
      contentContainerStyle={styles.content}
      data={rows}
      keyExtractor={(o) => o.id}
      ListHeaderComponent={header}
      renderItem={({ item }) => <OrderRow row={item} />}
      ListEmptyComponent={query.isPending ? <ActivityIndicator color="#c2410c" /> : query.isError ? undefined : <Text style={styles.detail}>{t(when === "past" ? "emptyPast" : "empty")}</Text>}
      ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator color="#c2410c" /> : undefined}
      onEndReached={() => query.hasNextPage && !query.isFetchingNextPage && void query.fetchNextPage()}
      onEndReachedThreshold={0.5}
      refreshControl={<RefreshControl refreshing={query.isRefetching && !query.isFetchingNextPage} onRefresh={() => void query.refetch()} colors={["#c2410c"]} tintColor="#c2410c" />}
    />
  );
}

/** One-choice filter as a row of chips that scrolls sideways (never the page). */
function Chips({ options, value, onChange, label }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" aria-label={label} contentContainerStyle={{ gap: 8 }}>
      {options.map((o) => {
        const selected = o.id === value;
        return (
          <Pressable key={o.id || "all"} accessibilityRole="radio" aria-checked={selected} onPress={() => onChange(o.id)} style={[styles.choice, selected && styles.choiceSelected, { borderRadius: 999 }]}>
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
