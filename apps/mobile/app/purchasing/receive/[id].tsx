import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Button, Card, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth, useKitchenZone } from "@/lib/auth";
import { today } from "@/lib/dates";
import { PURCHASING_QUERIES } from "@/lib/purchasing";
import type { PoLine, PurchaseOrder } from "@/lib/types";

type LineValues = { quantity: string; unitCost: string; expiryDate: string; lotNumber: string; costNote: string; extraReason: string };
const EMPTY: LineValues = { quantity: "", unitCost: "", expiryDate: "", lotNumber: "", costNote: "", extraReason: "" };

/**
 * Receive stock against an order, as the web's Receive drawer: the date, the supplier's invoice number, and per item still to arrive the quantity,
 * the unit cost actually paid, the expiry (required when the item tracks it), the lot, why it is free (cost 0) and why an extra is accepted (more than
 * ordered). Caterly checks every rule again; a retry of the same submission adds nothing.
 */
export default function ReceiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, api } = useAuth();
  const query = useQuery({ queryKey: ["purchase-order", id], queryFn: () => api.get<PurchaseOrder>(`/purchasing/${encodeURIComponent(id)}`), enabled: state.status === "signedIn" });
  const t = useTranslations("mobile.purchasing");
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data ? t("receiveTitle", { number: query.data.number }) : "", headerBackTitle: "" }} />
      <QueryView query={query}>{(po) => <Form po={po} />}</QueryView>
    </>
  );
}

function Form({ po }: { po: PurchaseOrder }) {
  const t = useTranslations("mobile.purchasing");
  const common = useTranslations("mobile.common");
  const { api } = useAuth();
  const client = useQueryClient();
  const open = po.lines.filter((l) => l.remaining > 0);
  // Made once when the screen opens, so a retry of the same submission is booked only once (as the web drawer).
  const [idempotencyKey] = useState(() => `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const zone = useKitchenZone();
  const [receivedDate, setReceivedDate] = useState(() => today(zone));
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [values, setValues] = useState<Record<string, LineValues>>({});
  const valueOf = (lineId: string) => values[lineId] ?? EMPTY;
  const setLine = (lineId: string, patch: Partial<LineValues>) => setValues((v) => ({ ...v, [lineId]: { ...(v[lineId] ?? EMPTY), ...patch } }));
  const book = useMutation({
    mutationFn: () =>
      api.post(`/purchasing/${encodeURIComponent(po.id)}/receipts`, {
        idempotencyKey,
        receivedDate,
        invoiceNumber,
        notes,
        lines: open
          .filter((l) => Number(valueOf(l.id).quantity) > 0)
          .map((l) => {
            const v = valueOf(l.id);
            const quantity = Number(v.quantity);
            return { itemId: l.id, quantity, unitCost: Number(v.unitCost), costNote: Number(v.unitCost) === 0 ? v.costNote : "", extraReason: quantity > l.remaining ? v.extraReason : "", expiryDate: v.expiryDate, lotNumber: v.lotNumber };
          }),
      }),
    onSuccess: async () => {
      await Promise.all(PURCHASING_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })));
      router.back();
    },
  });
  return (
    <>
      <Card>
        <Text style={styles.label}>{t("receivedDate")}</Text>
        <TextInput aria-label={t("receivedDate")} style={styles.input} value={receivedDate} onChangeText={setReceivedDate} inputMode="numeric" maxLength={10} />
        <Text style={styles.label}>{t("invoiceNumber")}</Text>
        <TextInput aria-label={t("invoiceNumber")} style={styles.input} value={invoiceNumber} onChangeText={setInvoiceNumber} />
        <Text style={styles.label}>{t("notesLabel")}</Text>
        <TextInput aria-label={t("notesLabel")} style={styles.input} value={notes} onChangeText={setNotes} />
        <Button label={t("fillRemaining")} onPress={() => setValues((v) => Object.fromEntries(open.map((l) => [l.id, { ...(v[l.id] ?? EMPTY), quantity: String(l.remaining), extraReason: "" }])))} secondary />
        <Text style={styles.label}>{t("fillHint")}</Text>
      </Card>
      {open.map((l) => (
        <Line key={l.id} line={l} value={valueOf(l.id)} onChange={(patch) => setLine(l.id, patch)} />
      ))}
      {book.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {book.error instanceof ApiError ? book.error.message : common("cantReach")}
        </Text>
      ) : null}
      <Button label={book.isPending ? t("working") : t("book")} onPress={() => book.mutate()} disabled={book.isPending} />
    </>
  );
}

function Line({ line, value, onChange }: { line: PoLine; value: LineValues; onChange: (patch: Partial<LineValues>) => void }) {
  const t = useTranslations("mobile.purchasing");
  const format = useFormatter();
  const field = (label: string, key: keyof LineValues, numeric?: "decimal" | "numeric") => (
    <View style={{ gap: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput aria-label={`${label}: ${line.name}`} style={styles.input} value={value[key]} onChangeText={(v) => onChange({ [key]: v })} {...(numeric ? { inputMode: numeric, keyboardType: numeric === "decimal" ? "decimal-pad" : "number-pad" } : {})} />
    </View>
  );
  const quantity = Number(value.quantity);
  return (
    <Card title={line.name}>
      {field(t("lineQuantity", { unit: line.unit, remaining: line.remaining }), "quantity", "decimal")}
      {quantity > line.remaining ? field(t("extraReason"), "extraReason") : null}
      {field(t("lineCost"), "unitCost", "decimal")}
      {line.lastCost != null ? <Text style={styles.label}>{t("lastCost", { cost: format.number(line.lastCost, { style: "currency", currency: "INR", maximumFractionDigits: 2 }) })}</Text> : null}
      {value.unitCost.trim() !== "" && Number(value.unitCost) === 0 ? field(t("freeReason"), "costNote") : null}
      {field(line.expiryRequired ? t("lineExpiry") : t("lineExpiryOptional"), "expiryDate", "numeric")}
      {field(t("lineLot"), "lotNumber")}
    </Card>
  );
}
