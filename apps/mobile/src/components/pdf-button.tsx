import { File, Paths } from "expo-file-system";
import * as IntentLauncher from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { useState } from "react";
import { Platform, Text, View } from "react-native";
import { useTranslations } from "use-intl";
import { Button, styles } from "@/components/ui";
import { CATERLY_URL } from "@/lib/config";
import { savedLocation, tokens } from "@/lib/tokens";

/**
 * Opens a Caterly PDF in the phone's own viewer (mobile plan, decision 4): downloaded with the app's token, then opened in a PDF app on Android, or
 * handed to the share sheet on iPhone (Quick Look). Expo web, the 375 px dev check only, opens it in a new tab. A failure says so and the same button tries again.
 */
export function PdfButton({ path, filename, label }: { path: string; filename: string; label: string }) {
  const t = useTranslations("mobile.documents");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function open() {
    setBusy(true);
    setFailed(false);
    try {
      const [token, location] = await Promise.all([tokens.get(), savedLocation.get()]);
      const headers: Record<string, string> = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(location ? { "x-caterly-location": location } : {}) };
      const url = new URL(`/api/mobile/v1${path}`, CATERLY_URL).toString();
      if (Platform.OS === "web") {
        const res = await fetch(url, { headers });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        window.open(URL.createObjectURL(await res.blob()), "_blank");
      } else {
        const safeName = `${filename.replace(/[^A-Za-z0-9_-]/g, "-")}.pdf`;
        const file = await File.downloadFileAsync(url, new File(Paths.cache, safeName), { headers, idempotent: true });
        // Android's share sheet only offers apps to send it to (Sharath, 2026-12-01 phone round): open it in a PDF viewer instead, and share
        // only when the phone has none. Flag 1 = FLAG_GRANT_READ_URI_PERMISSION, so the viewer may read the app's file.
        const viewed =
          Platform.OS === "android" &&
          (await IntentLauncher.startActivityAsync("android.intent.action.VIEW", { data: file.contentUri, type: "application/pdf", flags: 1 }).then(
            () => true,
            () => false,
          ));
        if (!viewed) await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: label });
      }
    } catch {
      setFailed(true);
    }
    setBusy(false);
  }

  return (
    <View>
      <Button label={busy ? t("opening") : label} onPress={() => void open()} disabled={busy} secondary />
      {failed ? (
        <Text style={styles.error} accessibilityRole="alert">
          {t("failed")}
        </Text>
      ) : null}
    </View>
  );
}
