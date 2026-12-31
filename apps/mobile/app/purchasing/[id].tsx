import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { PdfButton } from "@/components/pdf-button";
import { Button, Card, Loading, QueryView, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { PURCHASING_QUERIES } from "@/lib/purchasing";
import type { PurchaseOrder } from "@/lib/types";

/** The web's purchase order page with its buttons: send on WhatsApp / mark as ordered, receive, edit, cancel, delete, PDF. Caterly checks everything again. */
export default function PurchaseOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state, api } = useAuth();
  const query = useQuery({ queryKey: ["purchase-order", id], queryFn: () => api.get<PurchaseOrder>(`/purchasing/${encodeURIComponent(id)}`), enabled: state.status === "signedIn" });
  if (state.status === "loading") return <Loading />;
  if (state.status !== "signedIn") return <Redirect href="/" />;
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: query.data?.number ?? "", headerBackTitle: "" }} />
      <QueryView query={query}>{(po) => <Order po={po} />}</QueryView>
    </>
  );
}

type Ask = "sent" | "cancel" | "delete" | null;

function Order({ po }: { po: PurchaseOrder }) {
  const t = useTranslations("mobile.purchasing");
  const poStatus = useTranslations("poStatus");
  const common = useTranslations("mobile.common");
  const format = useFormatter();
  const money = (n: number) => format.money(n);
  const day = (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const { api } = useAuth();
  const client = useQueryClient();
  const [ask, setAsk] = useState<Ask>(null);
  const act = useMutation({
    mutationFn: (what: Exclude<Ask, null>) => {
      const path = `/purchasing/${encodeURIComponent(po.id)}`;
      return what === "delete" ? api.delete(path) : api.post(`${path}/${what === "sent" ? "ordered" : "cancel"}`, {});
    },
    onSuccess: async (_data, what) => {
      setAsk(null);
      if (what === "delete") {
        // Leave first: refreshing this screen's own order would only answer 404 now.
        client.removeQueries({ queryKey: ["purchase-order", po.id] });
        if (router.canGoBack()) router.back();
        else router.replace("/stock");
        await Promise.all(["stock", "supplier"].map((key) => client.invalidateQueries({ queryKey: [key] })));
        return;
      }
      await Promise.all(PURCHASING_QUERIES.map((key) => client.invalidateQueries({ queryKey: [key] })));
    },
  });
  const open = po.status === "ORDERED" || po.status === "PARTIALLY_RECEIVED";
  const question = ask === "sent" ? t("sentQuestion", { number: po.number, supplier: po.supplier.name }) : ask === "cancel" ? t("cancelQuestion", { number: po.number }) : ask === "delete" ? t("deleteQuestion", { number: po.number }) : null;
  const yes = ask === "sent" ? t("yesSent") : ask === "cancel" ? t("cancel") : t("delete");

  return (
    <>
      <Card>
        <View style={styles.row}>
          <Text style={styles.title}>{po.number}</Text>
          <Text style={styles.strong}>{poStatus(po.status)}</Text>
        </View>
        {po.can.costs ? (
          <Pressable accessibilityRole="link" onPress={() => router.push(`/supplier/${po.supplier.id}`)} style={[styles.link, { alignItems: "flex-start" }]}>
            <Text style={[styles.linkText, { color: "#c2410c", fontSize: 16 }]}>{t("supplier", { name: po.supplier.name })}</Text>
          </Pressable>
        ) : (
          <Text style={styles.detail}>{t("supplier", { name: po.supplier.name })}</Text>
        )}
        {question ? (
          <View style={styles.banner} accessibilityRole="alert">
            <Text style={styles.bannerText}>{question}</Text>
            <Button label={act.isPending ? t("working") : yes} onPress={() => act.mutate(ask!)} disabled={act.isPending} />
            <Button label={ask === "sent" ? t("notYet") : t("goBack")} onPress={() => setAsk(null)} disabled={act.isPending} secondary />
          </View>
        ) : null}
        {act.isError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {act.error instanceof ApiError ? act.error.message : common("cantReach")}
          </Text>
        ) : null}
        {po.status === "DRAFT" && po.whatsapp ? (
          <>
            {po.whatsapp.link ? (
              <Button
                label={t("sendWhatsapp")}
                onPress={() => {
                  void Linking.openURL(po.whatsapp!.link!);
                  setAsk("sent");
                }}
              />
            ) : po.sms ? null : (
              <Text style={styles.warn}>{t("noPhone")}</Text>
            )}
            {/* W8: the kitchen's text button. With text on, a missing WhatsApp link means WhatsApp is off or there is no number; the text row says which. */}
            {po.sms ? (
              po.sms.link ? (
                <Button
                  label={t("sendSms")}
                  onPress={() => {
                    void Linking.openURL(po.sms!.link!);
                    setAsk("sent");
                  }}
                />
              ) : (
                <Text style={styles.warn}>{t("noPhoneAny")}</Text>
              )
            ) : null}
            <Button label={t("markOrdered")} onPress={() => setAsk("sent")} secondary />
            <Text style={styles.label}>{t("draftHint")}</Text>
          </>
        ) : null}
        {open && po.can.receive ? <Button label={po.status === "PARTIALLY_RECEIVED" ? t("receiveRemaining") : t("receive")} onPress={() => router.push(`/purchasing/receive/${po.id}`)} /> : null}
        {po.status === "DRAFT" && po.can.edit ? <Button label={t("edit")} onPress={() => router.push(`/purchasing/form?id=${po.id}`)} secondary /> : null}
        <PdfButton path={`/purchasing/${encodeURIComponent(po.id)}/pdf`} filename={po.number} label={t("pdf")} />
        {po.can.edit && (po.status === "DRAFT" || po.status === "ORDERED") ? <Button label={t("cancel")} onPress={() => setAsk("cancel")} secondary /> : null}
        {po.can.delete && (po.status === "DRAFT" || po.status === "CANCELLED") ? <Button label={t("delete")} onPress={() => setAsk("delete")} secondary /> : null}
      </Card>

      <Card>
        {po.lines.map((l) => (
          <View key={l.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2 }}>
            <Text style={styles.strong}>{l.name}</Text>
            <Text style={styles.detail}>{[t("ordered", { quantity: l.quantity, unit: l.unit }), t("received", { quantity: l.receivedQuantity, unit: l.unit })].join(" · ")}</Text>
            {l.unitCost !== undefined ? <Text style={styles.detail}>{`${money(l.unitCost)} / ${l.unit} · ${money(l.unitCost * l.quantity)}`}</Text> : null}
          </View>
        ))}
        {po.total !== undefined ? <Text style={styles.title}>{t("total", { amount: money(po.total) })}</Text> : <Text style={styles.label}>{po.can.costs ? t("notPriced") : t("noCosts")}</Text>}
        {po.receivedValue ? <Text style={styles.detail}>{t("receivedValue", { amount: money(po.receivedValue) })}</Text> : null}
      </Card>

      {po.receipts.length > 0 || po.legacyQuantity > 0 ? (
        <Card title={t("receiptsTitle")}>
          {po.receipts.map((r) => (
            <View key={r.id} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: "#f1f5f9", gap: 2 }}>
              <Text style={styles.strong}>{[r.receivedDate ? t("receivedOn", { date: day(r.receivedDate) }) : null, r.invoiceNumber ? t("invoice", { number: r.invoiceNumber }) : null].filter(Boolean).join(" · ")}</Text>
              {r.lines.map((l) => (
                <Text key={l.id} style={styles.detail}>
                  {[
                    t("receiptLine", { name: l.name, quantity: l.quantity, unit: l.unit }),
                    l.unitCost !== undefined ? money(l.unitCost) : null,
                    l.expiryDate ? t("expiry", { date: day(l.expiryDate) }) : null,
                    l.lotNumber ? t("lot", { lot: l.lotNumber }) : null,
                    l.costNote ? t("free", { note: l.costNote }) : null,
                    l.extraQuantity > 0 ? t("extra", { quantity: l.extraQuantity, unit: l.unit, reason: l.extraReason ?? "" }) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              ))}
              {r.notes ? <Text style={styles.label}>{r.notes}</Text> : null}
            </View>
          ))}
          {po.legacyQuantity > 0 ? <Text style={styles.label}>{t("legacy", { quantity: po.legacyQuantity })}</Text> : null}
        </Card>
      ) : null}

      {po.notes ? (
        <Card title={t("notes")}>
          <Text style={styles.detail}>{po.notes}</Text>
        </Card>
      ) : null}
    </>
  );
}
