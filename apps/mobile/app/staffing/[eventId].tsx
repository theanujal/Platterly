import { useMutation, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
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
  const bookingText = useBookingText();
  const { api } = useAuth();
  const client = useQueryClient();
  const [warning, setWarning] = useState<Record<string, string>>({});
  const refresh = () => Promise.all(["staffing", "staffing-people", "my-events"].map((key) => client.invalidateQueries({ queryKey: [key] })));
  const pick = useMutation({
    mutationFn: (p: Pickable) => api.post<{ assignmentId: string; bookings: Booking[] }>(`/staffing/events/${encodeURIComponent(eventId)}/assignments`, { person: p.staffMemberId ? { staffMemberId: p.staffMemberId } : { memberId: p.memberId }, duty: duty.duty }),
    onSuccess: async (result) => {
      if (result.bookings.length) setWarning((w) => ({ ...w, [result.assignmentId]: t("alsoBooked", { what: bookingText(result.bookings) }) }));
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/staffing/assignments/${encodeURIComponent(id)}`), onSuccess: refresh });
  const busy = pick.isPending || remove.isPending;
  const failed = pick.error ?? remove.error;
  // Their usual duty first; the server sends them by name.
  const list = (people.data?.people ?? []).slice().sort((a, b) => Number(b.defaultDuty === duty.duty) - Number(a.defaultDuty === duty.duty));
  return (
    <Card title={dutyName(duty.duty)}>
      <Text style={styles.label}>{duty.planned > 0 ? t("picked", { count: duty.picks.length, planned: duty.planned }) : t("pickedOnly", { count: duty.picks.length })}</Text>
      {duty.picks.length === 0 ? <Text style={styles.detail}>{t("nobody")}</Text> : null}
      {duty.picks.map((p) => (
        <View key={p.id} style={{ gap: 2 }} testID="staff-pick">
          <View style={styles.row}>
            <Text style={styles.strong}>{p.name}</Text>
            {canEdit ? (
              <Pressable accessibilityRole="button" aria-label={t("remove", { name: p.name })} disabled={busy} onPress={() => remove.mutate(p.id)} style={[styles.link, { paddingHorizontal: 12 }]}>
                <Text style={[styles.linkText, { color: "#dc2626" }]}>✕</Text>
              </Pressable>
            ) : null}
          </View>
          {warning[p.id] ? <Text style={styles.warn}>{warning[p.id]}</Text> : null}
        </View>
      ))}
      {canEdit ? <Button label={open ? t("close") : t("add")} onPress={onToggle} secondary /> : null}
      {open ? (
        <View style={styles.choices}>
          {people.isPending ? <Text style={styles.detail}>{t("working")}</Text> : null}
          {people.isError ? <StaleBanner query={people} /> : null}
          {people.data && list.length === 0 ? <Text style={styles.detail}>{t("noPeople")}</Text> : null}
          {list.map((p) => (
            <Pressable key={p.key} accessibilityRole="button" disabled={busy} onPress={() => pick.mutate(p)} style={styles.choice} testID="pick-person">
              <Text style={styles.choiceText}>{p.name}</Text>
              <Text style={p.bookings.length ? styles.warn : styles.label}>{p.bookings.length ? t("booked", { what: bookingText(p.bookings) }) : t("free")}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {failed ? (
        <Text style={styles.error} accessibilityRole="alert">
          {failed instanceof ApiError ? failed.message : common("cantReach")}
        </Text>
      ) : null}
    </Card>
  );
}
