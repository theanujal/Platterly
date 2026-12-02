import { useState } from "react";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { LANGUAGE_NAMES, type Locale } from "../../../../packages/messages/index";
import { Button, Card, styles } from "@/components/ui";
import { useAuth, type Me } from "@/lib/auth";
import { APP_LOCALES, useAppLocale } from "@/lib/i18n";
import { ACCOUNT_URL } from "@/lib/config";

export default function AccountScreen() {
  const { state, signOut } = useAuth();
  const t = useTranslations("mobile.account");
  const role = useTranslations("roles");
  const common = useTranslations("mobile.common");
  const staffing = useTranslations("mobile.staffing");
  const team = useTranslations("mobile.team");
  const finance = useTranslations("mobile.finance");
  const reports = useTranslations("mobile.reports");
  if (state.status !== "signedIn") return null;
  const { me } = state;
  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Card>
        <Text style={styles.label}>{t("signedInAs")}</Text>
        <Text style={styles.title}>{me.user.name}</Text>
        <Text style={styles.detail}>{me.user.email}</Text>
        <Text style={styles.detail}>{t("business", { business: me.organization.name, role: role.has(me.role as never) ? role(me.role as never) : me.role })}</Text>
        {me.location.enabled ? <Location location={me.location} /> : null}
        <Language />
        <Button label={staffing("myEvents")} onPress={() => router.push("/my-events")} secondary />
        {me.can.team ? <Button label={team("title")} onPress={() => router.push("/team")} secondary /> : null}
        {me.can.finance ? <Button label={finance("title")} onPress={() => router.push("/finance")} secondary /> : null}
        {me.can.reports ? <Button label={reports("title")} onPress={() => router.push("/reports")} secondary /> : null}
        <Button label={common("signOut")} onPress={signOut} secondary />
        <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${ACCOUNT_URL}/profile`)} style={styles.link}>
          <Text style={styles.linkText}>{t("deleteAccount")}</Text>
        </Pressable>
      </Card>
    </ScrollView>
  );
}

/**
 * The interface language (languages plan, Part B, L3): saved on the person, so the Caterly website follows it too. Shown only when the build
 * offers more than one (a release build offers English alone until a translation is reviewed). Each language is listed in its own script.
 */
function Language() {
  const { api, reload } = useAuth();
  const t = useTranslations("mobile.account");
  const current = useAppLocale();
  const [failed, setFailed] = useState(false);
  if (APP_LOCALES.length < 2) return null;
  const choose = async (locale: Locale) => {
    setFailed(false);
    try {
      await api.put("/me/locale", { locale });
      await reload();
    } catch {
      setFailed(true);
    }
  };
  return (
    <View accessibilityRole="radiogroup" aria-label={t("language")} style={styles.choices}>
      <Text style={styles.label}>{t("language")}</Text>
      {APP_LOCALES.map((l) => {
        const selected = l === current;
        return (
          <Pressable key={l} accessibilityRole="radio" aria-checked={selected} onPress={() => void choose(l)} style={[styles.choice, selected && styles.choiceSelected]}>
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{LANGUAGE_NAMES[l]}</Text>
          </Pressable>
        );
      })}
      {failed ? <Text style={styles.error}>{t("languageFailed")}</Text> : null}
    </View>
  );
}

/** Which location the lists show. The owner switches (like the web header's switcher); anyone else just sees theirs. */
function Location({ location }: { location: Me["location"] }) {
  const { switchLocation } = useAuth();
  const t = useTranslations("mobile.account");
  const current = location.options.find((o) => o.id === location.locationId)?.name ?? t("allLocations");
  if (!location.canSwitch) return <Text style={styles.detail}>{t("locationFixed", { name: current })}</Text>;
  const choices = [{ id: null, name: t("allLocations") }, ...location.options];
  return (
    <View accessibilityRole="radiogroup" aria-label={t("location")} style={styles.choices}>
      <Text style={styles.label}>{t("location")}</Text>
      {choices.map((o) => {
        const selected = o.id === location.locationId;
        return (
          <Pressable key={o.id ?? "all"} accessibilityRole="radio" aria-checked={selected} onPress={() => void switchLocation(o.id)} style={[styles.choice, selected && styles.choiceSelected]}>
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]}>{o.name}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
