import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { ApiError } from "@/lib/api";

export function Button({ label, onPress, secondary, disabled }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.buttonDisabled]}>
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

/** A radio group of big touch targets (as the Account tab's location picker). `hint` is a second line under a choice. */
export function Choices<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[] }) {
  return (
    <View accessibilityRole="radiogroup" aria-label={label} style={styles.choices}>
      <Text style={styles.label}>{label}</Text>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable key={o.value} accessibilityRole="radio" aria-checked={selected} onPress={() => onChange(o.value)} style={[styles.choice, selected && styles.choiceSelected]}>
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{o.label}</Text>
            {o.hint ? <Text style={styles.label}>{o.hint}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** One-choice filter as a row of chips that scrolls sideways (never the page). */
export function Chips({ options, value, onChange, label }: { options: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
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

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {title ? <Text style={styles.cardTitle} accessibilityRole="header">{title}</Text> : null}
      {children}
    </View>
  );
}

/**
 * One loaded screen: pull to refresh; a spinner the first time; the error and Retry when nothing has loaded; and when a refresh fails after something
 * did load, that data stays on screen under a banner saying when it loaded (mobile plan, Phase 2 step 1: offline banner and Retry, no queued writes).
 */
export function QueryView<T>({ query, children }: { query: UseQueryResult<T>; children: (data: T) => ReactNode }) {
  if (query.isPending) {
    return (
      <View style={[styles.page, styles.center]}>
        <ActivityIndicator color="#c2410c" />
      </View>
    );
  }
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} colors={["#c2410c"]} tintColor="#c2410c" />}>
      <StaleBanner query={query} />
      {query.data !== undefined ? children(query.data) : null}
    </ScrollView>
  );
}

/** The first moment of the app, while the saved sign-in is checked: a spinner, never a redirect (a screen opened by its address must not lose it). */
export function Loading() {
  return (
    <View style={[styles.page, styles.center]}>
      <ActivityIndicator color="#c2410c" />
    </View>
  );
}

/** A failed load: the error when nothing loaded yet; otherwise when the shown data loaded. Retry either way. */
export function StaleBanner({ query }: { query: Pick<UseQueryResult<unknown>, "isError" | "error" | "data" | "dataUpdatedAt" | "refetch"> }) {
  const t = useTranslations("mobile.common");
  const format = useFormatter();
  if (!query.isError) return null;
  const message = query.error instanceof ApiError ? query.error.message : t("cantReach");
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <Text style={styles.bannerText}>{query.data === undefined ? message : t("stale", { time: format.dateTime(new Date(query.dataUpdatedAt), { timeStyle: "short" }) })}</Text>
      <Pressable accessibilityRole="button" onPress={() => void query.refetch()} style={styles.bannerButton}>
        <Text style={styles.bannerButtonText}>{t("retry")}</Text>
      </Pressable>
    </View>
  );
}

export const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff8f2" },
  content: { padding: 16, gap: 16 },
  padded: { padding: 20, gap: 20 },
  center: { alignItems: "center", justifyContent: "center" },
  brand: { fontSize: 28, fontWeight: "700", color: "#c2410c" },
  card: { backgroundColor: "#ffffff", borderRadius: 12, padding: 16, gap: 8, borderWidth: 1, borderColor: "#e5e7eb" },
  cardTitle: { fontSize: 17, fontWeight: "600", color: "#0f172a" },
  label: { fontSize: 14, color: "#475569" },
  title: { fontSize: 20, fontWeight: "600", color: "#0f172a" },
  detail: { fontSize: 15, color: "#475569" },
  strong: { fontSize: 16, fontWeight: "600", color: "#0f172a" },
  warn: { fontSize: 14, color: "#b45309" },
  error: { fontSize: 14, color: "#dc2626" },
  input: { borderWidth: 1, borderColor: "#878d98", borderRadius: 10, minHeight: 48, paddingHorizontal: 12, fontSize: 16, color: "#0f172a", backgroundColor: "#ffffff" },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 },
  buttonDisabled: { opacity: 0.5 },
  button: { marginTop: 8, backgroundColor: "#c2410c", borderRadius: 10, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  buttonSecondary: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#c2410c" },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
  buttonTextSecondary: { color: "#c2410c" },
  choices: { gap: 8, marginTop: 8 },
  choice: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: "#878d98", paddingHorizontal: 12, justifyContent: "center" },
  choiceSelected: { borderColor: "#c2410c", backgroundColor: "#fff1e6" },
  choiceText: { fontSize: 16, color: "#0f172a" },
  choiceTextSelected: { color: "#c2410c", fontWeight: "600" },
  link: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  linkText: { color: "#475569", fontSize: 14, textDecorationLine: "underline" },
  banner: { backgroundColor: "#fef3c7", borderColor: "#f59e0b", borderWidth: 1, borderRadius: 10, padding: 12, gap: 8 },
  bannerText: { color: "#78350f", fontSize: 14 },
  bannerButton: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: "#b45309" },
  bannerButtonText: { color: "#78350f", fontSize: 15, fontWeight: "600" },
});
