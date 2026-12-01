import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, Card, Loading, QueryView, StaleBanner, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useBookingText } from "@/lib/booking";
import type { Booking, Duty, Pickable, StaffingEvent } from "@/lib/types";

/** One order's staff (#136; web: the Staffing card): the Event Manager, and per duty who is going, with picking where the role may. */
export default function StaffingScreen() {
  const { eventId } = useLocalSearchParams<{ eventId: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.staffing");
  const query = useQuery({ queryKey: ["staffing", eventId], queryFn: () => api.get<StaffingEvent>(`/staffing/events/${encodeURIComponent(eventId)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.orderNumber ? `${t("title")} · ${query.data.orderNumber}` : t("title"), headerBackTitle: "" }} />
      <QueryView query={query}>{(event) => <Staffing event={event} />}</QueryView>
    </>
  );
}

function Staffing({ event }: { event: StaffingEvent }) {
  const t = useTranslations("mobile.staffing");
  const { api } = useAuth();
  const [adding, setAdding] = useState<Duty | null>(null);
  // The pick list (with free / booked) loads only for someone who may pick, and only once they open it.
  const people = useQuery({ queryKey: ["staffing-people", event.id], queryFn: () => api.get<{ people: Pickable[] }>(`/staffing/events/${encodeURIComponent(event.id)}/people`), enabled: event.can.edit && adding !== null });
  return (
    <>
      <Card>
        <Text style={styles.title}>{event.customerName}</Text>
        <View style={styles.row}>
          <Text style={styles.label}>{t("manager")}</Text>
          <Text style={styles.strong}>{event.eventManager ?? t("noManager")}</Text>
        </View>
      </Card>
      {event.duties.map((d) => (
        <DutyCard key={d.duty} eventId={event.id} duty={d} canEdit={event.can.edit} open={adding === d.duty} onToggle={() => setAdding(adding === d.duty ? null : d.duty)} people={people} />
      ))}
    </>
  );
}

function DutyCard({
  eventId,
  duty,
  canEdit,
  open,
  onToggle,
  people,
}: {
  eventId: string;
  duty: StaffingEvent["duties"][number];
  canEdit: boolean;
  open: boolean;
  onToggle: () => void;
  people: UseQueryResult<{ people: Pickable[] }>;
}) {
  const t = useTranslations("mobile.staffing");
  const dutyName = useTranslations("staffDuty");
  const common = useTranslations("mobile.common");
  const { api } = useAuth();
  const client = useQueryClient();
  const [warning, setWarning] = useState<Record<string, string>>({});
  // The pick whose ✕ was tapped: removing asks first (Sharath, 2026-12-01 phone round; the web removes at once).
  const [asking, setAsking] = useState<string | null>(null);
  const refresh = () => Promise.all(["staffing", "staffing-people", "my-events"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/staffing/assignments/${encodeURIComponent(id)}`), onSuccess: () => setAsking(null), onSettled: refresh });
  const failed = (err: unknown) => (
    <Text style={styles.error} accessibilityRole="alert">
      {err instanceof ApiError ? err.message : common("cantReach")}
    </Text>
  );
  return (
    <Card title={dutyName(duty.duty)}>
      <Text style={styles.label}>{duty.planned > 0 ? t("picked", { count: duty.picks.length, planned: duty.planned }) : t("pickedOnly", { count: duty.picks.length })}</Text>
      {duty.picks.length === 0 ? <Text style={styles.detail}>{t("nobody")}</Text> : null}
      {duty.picks.map((p) => (
        <View key={p.id} style={{ gap: 2 }} testID="staff-pick">
          <View style={styles.row}>
            <Text style={styles.strong}>{p.name}</Text>
            {canEdit && asking !== p.id ? (
              <Pressable accessibilityRole="button" aria-label={t("remove", { name: p.name })} disabled={remove.isPending} onPress={() => setAsking(p.id)} style={[styles.link, { paddingHorizontal: 12 }]}>
                <Text style={[styles.linkText, { color: "#dc2626" }]}>✕</Text>
              </Pressable>
            ) : null}
          </View>
          {warning[p.id] ? <Text style={styles.warn}>{warning[p.id]}</Text> : null}
          {asking === p.id ? (
            <View style={styles.banner} accessibilityRole="alert">
              <Text style={styles.bannerText}>{t("removeQuestion", { name: p.name, duty: dutyName(duty.duty) })}</Text>
              <Button label={remove.isPending ? t("working") : t("removeYes")} onPress={() => remove.mutate(p.id)} disabled={remove.isPending} />
              <Button label={t("cancel")} onPress={() => setAsking(null)} disabled={remove.isPending} secondary />
              {remove.isError ? failed(remove.error) : null}
            </View>
          ) : null}
        </View>
      ))}
      {canEdit && !open ? <Button label={t("add")} onPress={onToggle} secondary /> : null}
      {open ? <Picker eventId={eventId} duty={duty.duty} people={people} onDone={onToggle} onWarning={(id, text) => setWarning((w) => ({ ...w, [id]: text }))} refresh={refresh} failed={failed} /> : null}
    </Card>
  );
}

/**
 * The open "Add person" list. Taps only mark people; Save adds them all, Cancel drops them (Sharath, 2026-12-01 phone round: a stray tap
 * shouldn't put someone on an order; the web still saves each pick at once). Unmounted on close, so the marks never outlive it.
 */
function Picker({
  eventId,
  duty,
  people,
  onDone,
  onWarning,
  refresh,
  failed,
}: {
  eventId: string;
  duty: Duty;
  people: UseQueryResult<{ people: Pickable[] }>;
  onDone: () => void;
  onWarning: (assignmentId: string, text: string) => void;
  refresh: () => Promise<unknown>;
  failed: (err: unknown) => ReactNode;
}) {
  const t = useTranslations("mobile.staffing");
  const bookingText = useBookingText();
  const { api } = useAuth();
  const [chosen, setChosen] = useState<string[]>([]);
  // Their usual duty first; the server sends them by name.
  const list = (people.data?.people ?? []).slice().sort((a, b) => Number(b.defaultDuty === duty) - Number(a.defaultDuty === duty));
  const save = useMutation({
    // One by one, as the web adds them; each saved person leaves the marks, so a retry after a failure never adds anyone twice.
    mutationFn: async (picks: Pickable[]) => {
      for (const p of picks) {
        const result = await api.post<{ assignmentId: string; bookings: Booking[] }>(`/staffing/events/${encodeURIComponent(eventId)}/assignments`, { person: p.staffMemberId ? { staffMemberId: p.staffMemberId } : { memberId: p.memberId }, duty });
        if (result.bookings.length) onWarning(result.assignmentId, t("alsoBooked", { what: bookingText(result.bookings) }));
        setChosen((c) => c.filter((key) => key !== p.key));
      }
    },
    onSuccess: onDone,
    onSettled: refresh,
  });
  const toggle = (key: string) => setChosen((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  return (
    <View style={styles.choices}>
      {people.isPending ? <Text style={styles.detail}>{t("working")}</Text> : null}
      {people.isError ? <StaleBanner query={people} /> : null}
      {people.data && list.length === 0 ? <Text style={styles.detail}>{t("noPeople")}</Text> : null}
      {list.length ? <Text style={styles.label}>{t("pickHint")}</Text> : null}
      {list.map((p) => {
        const selected = chosen.includes(p.key);
        return (
          <Pressable key={p.key} accessibilityRole="checkbox" aria-checked={selected} disabled={save.isPending} onPress={() => toggle(p.key)} style={[styles.choice, selected && styles.choiceSelected]} testID="pick-person">
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{selected ? `✓ ${p.name}` : p.name}</Text>
            <Text style={p.bookings.length ? styles.warn : styles.label}>{p.bookings.length ? t("booked", { what: bookingText(p.bookings) }) : t("free")}</Text>
          </Pressable>
        );
      })}
      <Button label={save.isPending ? t("working") : t("save", { count: chosen.length })} onPress={() => save.mutate(list.filter((p) => chosen.includes(p.key)))} disabled={save.isPending || chosen.length === 0} />
      <Button label={t("cancel")} onPress={onDone} disabled={save.isPending} secondary />
      {save.isError ? failed(save.error) : null}
    </View>
  );
}
