import { Text, View } from "react-native";
import { styles } from "@/components/ui";

export type BarRow = { label: string; value: number; text: string; sub?: string };

/** The web reports' BarList: one row per label, the bar's width a share of the largest value. No chart library. */
export function BarRows({ rows, empty }: { rows: BarRow[]; empty: string }) {
  if (rows.length === 0) return <Text style={styles.detail}>{empty}</Text>;
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r, i) => (
        <View key={`${r.label}-${i}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text style={[styles.detail, { flexShrink: 1 }]}>{r.label}</Text>
            <Text style={styles.strong}>{r.text}</Text>
          </View>
          <View style={{ height: 8, borderRadius: 4, backgroundColor: "#f5f5f4" }}>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: "#c2410c", width: `${Math.max(2, (Math.abs(r.value) / max) * 100)}%` }} />
          </View>
          {r.sub ? <Text style={styles.label}>{r.sub}</Text> : null}
        </View>
      ))}
    </View>
  );
}
