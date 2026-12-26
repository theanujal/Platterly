import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, Card, Choices, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PURCHASING_QUERIES } from "@/lib/purchasing";
import type { PoForm, PurchaseOrder } from "@/lib/types";

/**
 * New purchase order, Reorder low stock (`?from=low-stock`) or Edit a draft (`?id=`), as the web's order form: pick the supplier, then a quantity
 * for each item that supplier provides (Products Supplied). No prices: the cost is entered when the stock arrives. Caterly checks everything again.
 */
export default function PurchaseOrderFormScreen() {
  const { id, from } = useLocalSearchParams<{ id?: string; from?: string }>();
  const { state, api } = useAuth();
  const t = useTranslations("mobile.purchasing");
  const query = useQuery({
    queryKey: ["purchase-form", id ?? null, from ?? null],
    queryFn: async () => {
      const po = id ? await api.get<PurchaseOrder>(`/purchasing/${encodeURIComponent(id)}`) : null;
      const params = new URLSearchParams({ ...(from === "low-stock" ? { from } : {}), ...(po ? { supplier: po.supplier.id } : {}) }).toString();
      return { po, form: await api.get<PoForm>(`/purchasing/form${params ? `?${params}` : ""}`) };
    },
    enabled: state.status === "signedIn",
    // A form keeps what the person typed: never refetch underneath it.
    staleTime: Infinity,
    // But ask again each time it opens: a kept copy has the last location's items, or a draft's quantities from before the last save.
    gcTime: 0,
  });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.po ? t("editTitle", { number: query.data.po.number }) : t("newTitle"), headerBackTitle: "" }} />
      <QueryView query={query}>{({ po, form }) => <Form po={po} form={form} />}</QueryView>
    </>
  );
}

function Form({ po, form }: { po: PurchaseOrder | null; form: PoForm }) {
  const t = useTranslations("mobile.purchasing");
  const common = useTranslations("mobile.common");
  const { api } = useAuth();
  const client = useQueryClient();
  const [supplierId, setSupplierId] = useState(po?.supplier.id ?? (form.suppliers.length === 1 ? form.suppliers[0]!.id : ""));
  const [notes, setNotes] = useState(po?.notes ?? "");
  const start = po ? po.lines.map((l) => [l.inventoryId, String(l.quantity)]) : form.suggested.map((s) => [s.inventoryId, String(s.quantity)]);
  const [quantities, setQuantities] = useState<Record<string, string>>(Object.fromEntries(start));
  // What the chosen supplier can be ordered: its Products Supplied, plus the lines an edited draft already had for that supplier (as the web form).
  const allowed = new Set(form.supplierProducts[supplierId] ?? []);
  if (po && supplierId === po.supplier.id) for (const l of po.lines) allowed.add(l.inventoryId);
  const items = form.items.filter((i) => allowed.has(i.id));
  const supplierName = form.suppliers.find((s) => s.id === supplierId)?.name ?? "";
  const notSupplied = form.suggested.filter((s) => !allowed.has(s.inventoryId)).length;
  const save = useMutation({
    mutationFn: () => {
      const body = { supplierId, notes, items: items.filter((i) => Number(quantities[i.id]) > 0).map((i) => ({ inventoryId: i.id, quantity: Number(quantities[i.id]) })) };
      return po ? api.put<{ ok: true }>(`/purchasing/${encodeURIComponent(po.id)}`, body).then(() => ({ id: po.id })) : api.post<{ id: string }>("/purchasing", body);
    },
    onSuccess: async ({ id }) => {
      await Promise.all(PURCHASING_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })));
      // An edit goes back to the order it came from; a new order replaces the form with its own page.
      if (po) router.back();
      else router.replace(`/purchasing/${id}`);
    },
  });
  if (form.suppliers.length === 0) return <Text style={styles.detail}>{t("noSuppliers")}</Text>;
  return (
    <Card>
      <Text style={styles.label}>{t("draftNote")}</Text>
      <Choices label={t("chooseSupplier")} value={supplierId} onChange={setSupplierId} options={form.suppliers.map((s) => ({ value: s.id, label: s.name }))} />
      {supplierId && items.length === 0 ? <Text style={styles.warn}>{t("noProducts", { supplier: supplierName })}</Text> : null}
      {supplierId && notSupplied > 0 ? <Text style={styles.warn}>{t("notSupplied", { count: notSupplied, supplier: supplierName })}</Text> : null}
      {items.map((i) => (
        <View key={i.id} style={{ gap: 4 }}>
          <Text style={styles.label}>{t("quantity", { name: i.name, unit: i.unit })}</Text>
          <TextInput aria-label={t("quantity", { name: i.name, unit: i.unit })} style={styles.input} value={quantities[i.id] ?? ""} onChangeText={(v) => setQuantities((q) => ({ ...q, [i.id]: v }))} keyboardType="decimal-pad" inputMode="decimal" />
        </View>
      ))}
      <Text style={styles.label}>{t("notesLabel")}</Text>
      <TextInput aria-label={t("notesLabel")} style={[styles.input, { minHeight: 80, paddingTop: 10 }]} value={notes} onChangeText={setNotes} multiline maxLength={2000} />
      {save.isError ? (
        <Text style={styles.error} accessibilityRole="alert">
          {save.error instanceof ApiError ? save.error.message : common("cantReach")}
        </Text>
      ) : null}
      <Button label={save.isPending ? t("working") : t("save")} onPress={() => save.mutate()} disabled={save.isPending || !supplierId} />
    </Card>
  );
}
