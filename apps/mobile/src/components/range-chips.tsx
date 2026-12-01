import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, Chips, styles } from "@/components/ui";
import { RANGE_PRESETS, type RangeQuery } from "@/lib/range";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The web Finance and Reports range filter: five presets, or Custom with two typed dates (as Record payment types its date). */
export function RangeChips({ value, onChange }: { value: RangeQuery; onChange: (v: RangeQuery) => void }) {
  const t = useTranslations("mobile.finance");
  const [custom, setCustom] = useState("from" in value);
  const [from, setFrom] = useState("from" in value ? value.from : "");
  const [to, setTo] = useState("from" in value ? value.to : "");
  const picked = custom ? "custom" : "range" in value ? value.range : "custom";
  const pick = (id: string) => {
    if (id === "custom") return setCustom(true);
    setCustom(false);
    onChange({ range: id as (typeof RANGE_PRESETS)[number] });
  };
  const valid = DATE.test(from) && DATE.test(to);
  return (
    <View style={{ gap: 8 }}>
      <Chips label={t("period")} options={[...RANGE_PRESETS, "custom"].map((id) => ({ id, label: t(`ranges.${id}` as never) }))} value={picked} onChange={pick} />
      {custom ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.label}>{t("from")}</Text>
          <TextInput aria-label={t("from")} style={styles.input} value={from} onChangeText={setFrom} inputMode="numeric" maxLength={10} />
          <Text style={styles.label}>{t("to")}</Text>
          <TextInput aria-label={t("to")} style={styles.input} value={to} onChangeText={setTo} inputMode="numeric" maxLength={10} />
          {from && to && !valid ? <Text style={styles.warn}>{t("badDates")}</Text> : null}
          <Button label={t("apply")} onPress={() => onChange({ from, to })} disabled={!valid} secondary />
        </View>
      ) : null}
    </View>
  );
}
