import { Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { useFormatter } from "@/lib/format";
import { Card, styles } from "@/components/ui";
import type { ExpenseRow } from "@/lib/types";
import { useServerLabels } from "@/lib/use-server-labels";

export const GREEN = "#15803d";
export const RED = "#b91c1c";

/** One place for the app's money and percent formats on the finance screens (the web's inr() and percent()). */
export function useMoney() {
  const format = useFormatter();
  return {
    inr: (n: number) => format.number(n, { style: "currency", currency: "INR", maximumFractionDigits: 2 }),
    percent: (n: number | null) => (n === null ? "—" : `${format.number(n, { maximumFractionDigits: 2 })}%`),
    day: (iso: string) => format.dateTime(new Date(iso), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
  };
}

export function Tiles({ tiles }: { tiles: { label: string; value: string; color?: string; hint?: string }[] }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {tiles.map((tile) => (
        <View key={tile.label} style={[styles.card, { flexBasis: "47%", flexGrow: 1, padding: 12, gap: 4 }]}>
          <Text style={styles.label}>{tile.label}</Text>
          <Text style={[styles.strong, { fontSize: 18 }, tile.color ? { color: tile.color } : null]}>{tile.value}</Text>
          {tile.hint ? <Text style={styles.label}>{tile.hint}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function Figure({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.detail}>{label}</Text>
      <Text style={styles.strong}>{value}</Text>
    </View>
  );
}

export function ExpenseCard({ row }: { row: Pick<ExpenseRow, "category" | "categoryLabel" | "amount" | "spentAt" | "paymentMethod" | "supplierName" | "notes"> & Partial<ExpenseRow> }) {
  const t = useTranslations("mobile.finance");
  const method = useTranslations("paymentMethod");
  const labels = useServerLabels();
  const { inr, day } = useMoney();
  const order = row.orderNumber ? [row.orderNumber, row.customerName].filter(Boolean).join(" · ") : row.orderId === null ? t("company") : null;
  return (
    <Card>
      <View style={styles.row}>
        <Text style={styles.strong}>{labels.expenseCategory(row.category, row.categoryLabel)}</Text>
        <Text style={styles.strong}>{inr(row.amount)}</Text>
      </View>
      <Text style={styles.detail}>{[day(row.spentAt), row.paymentMethod ? (method.has(row.paymentMethod as never) ? method(row.paymentMethod as never) : row.paymentMethod) : null, row.supplierName].filter(Boolean).join(" · ")}</Text>
      {order ? <Text style={styles.label}>{order}</Text> : null}
      {row.notes ? <Text style={styles.label}>{row.notes}</Text> : null}
      {row.recurring ? <Text style={styles.label}>{t("recurring")}</Text> : null}
    </Card>
  );
}
