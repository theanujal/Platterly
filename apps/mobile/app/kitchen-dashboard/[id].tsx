import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { PdfButton } from "@/components/pdf-button";
import { StaffButton } from "@/components/staff-button";
import { Button, Card, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { PrepSheet } from "@/lib/types";

const STAGES = ["PENDING", "IN_PREPARATION", "READY", "DELIVERED"] as const;

/** The web prep sheet (path /kitchen-dashboard/[id]): what to cook per meal, the notes, and the stage buttons for roles that may move the stage. */
export default function PrepSheetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.kitchen");
  const query = useQuery({ queryKey: ["kitchen-sheet", id], queryFn: () => api.get<PrepSheet>(`/kitchen/${encodeURIComponent(id)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.customerName ?? t("title"), headerBackTitle: "" }} />
      <QueryView query={query}>{(sheet) => <Sheet sheet={sheet} />}</QueryView>
    </>
  );
}

function Sheet({ sheet }: { sheet: PrepSheet }) {
  const t = useTranslations("mobile.kitchen");
  const stage = useTranslations("kitchenStage");
  const meal = useTranslations("mealType");
  const documents = useTranslations("mobile.documents");
  const format = useFormatter();
  const day = (iso: string, withYear = false) => format.dateTime(new Date(iso), { weekday: "short", day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}), timeZone: "UTC" });
  const facts = [sheet.orderNumber, sheet.eventTypeName, sheet.isMultiOrder ? t("multiOrder") : null].filter(Boolean).join(" · ");
  // At 0% extra the cook quantity is the guest quantity: show only that, as the web does (#132).
  const showCook = sheet.extraPercent > 0;
  return (
    <>
      <Card>
        <Text style={styles.title}>{stage(sheet.stage as never)}</Text>
        <Text style={styles.detail}>{facts}</Text>
        <Text style={styles.detail}>{[day(sheet.date, true), t("guests", { count: sheet.guests }), sheet.location].filter(Boolean).join(" · ")}</Text>
        {sheet.can.updateStage ? <StageButtons sheet={sheet} /> : null}
        {sheet.can.pdf ? <PdfButton path={`/kitchen/${encodeURIComponent(sheet.id)}/pdf`} filename={`kitchen-${sheet.orderNumber ?? sheet.id}`} label={documents("kitchenSheet")} /> : null}
        <StaffButton eventId={sheet.eventId} />
      </Card>
      <Card title={t("notes")}>
        {sheet.notes.length === 0 ? <Text style={styles.label}>{t("noNotes")}</Text> : sheet.notes.map((n, i) => <Text key={i} style={styles.detail}>{n}</Text>)}
      </Card>
      {sheet.meals.length === 0 ? <Text style={styles.detail}>{t("noDishes")}</Text> : showCook ? <Text style={styles.label}>{t("extra", { percent: sheet.extraPercent })}</Text> : null}
      {sheet.meals.map((m, i) => (
        <Card key={`${m.date}-${m.mealType}-${i}`} title={`${meal(m.mealType as never)} · ${day(m.date)}`}>
          {m.menuName ? <Text style={styles.label}>{m.menuName}</Text> : null}
          {m.categories.map((c) => (
            <View key={c.name} style={{ gap: 4, marginTop: 6 }}>
              <View style={styles.row}>
                <Text style={[styles.label, { fontWeight: "600" }]}>{c.name}</Text>
                <Text style={styles.label}>
                  {showCook ? `${t("forGuests")} / ${t("cook")}` : t("forGuests")}
                </Text>
              </View>
              {c.items.map((item, j) => (
                <View key={`${item.name}-${j}`} style={[styles.row, { alignItems: "flex-start" }]}>
                  <Text style={[styles.detail, { flexShrink: 1, color: "#0f172a" }]}>{item.name}</Text>
                  <Text style={styles.strong}>
                    {showCook ? `${item.guestQuantity} / ${item.cookQuantity}` : item.guestQuantity}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </Card>
      ))}
    </>
  );
}

/**
 * The web's stage control for a phone: one big button to the next stage, and the other stages below it (free choice, as on the web). The server's
 * refusal is shown as it is worded; nothing is queued when offline.
 */
function StageButtons({ sheet }: { sheet: PrepSheet }) {
  const { api } = useAuth();
  const t = useTranslations("mobile.kitchen");
  const common = useTranslations("mobile.common");
  const stage = useTranslations("kitchenStage");
  const client = useQueryClient();
  const move = useMutation({
    mutationFn: (status: string) => api.post(`/kitchen/${encodeURIComponent(sheet.id)}/status`, { status }),
    onSuccess: () => Promise.all(["kitchen-sheet", "kitchen", "dashboard", "orders", "order"].map((key) => client.invalidateQueries({ queryKey: [key] }))),
  });
  const index = STAGES.indexOf(sheet.stage as (typeof STAGES)[number]);
  const next = index >= 0 ? STAGES[index + 1] : undefined;
  const others = STAGES.filter((s) => s !== sheet.stage && s !== next);
  return (
    <View style={{ gap: 4 }}>
      {next ? <Button label={move.isPending ? t("moving") : t("markAs", { stage: stage(next) })} onPress={() => move.mutate(next)} disabled={move.isPending} /> : null}
      {move.isError ? <Text style={styles.error} accessibilityRole="alert">{move.error instanceof ApiError ? move.error.message : common("cantReach")}</Text> : null}
      <Text style={[styles.label, { marginTop: 8 }]}>{t("otherStages")}</Text>
      <View style={[styles.row, { justifyContent: "flex-start" }]}>
        {others.map((s) => (
          <View key={s} style={{ flexGrow: 1 }}>
            <Button label={stage(s)} onPress={() => move.mutate(s)} disabled={move.isPending} secondary />
          </View>
        ))}
      </View>
    </View>
  );
}
