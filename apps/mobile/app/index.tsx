import { Redirect } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslations } from "use-intl";
import { Button, styles } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Email, then the 6-digit code Caterly sends by email (and WhatsApp). */
function SignIn({ notice, offline }: { notice?: string; offline: boolean }) {
  const { requestCode, verifyCode, reload } = useAuth();
  const t = useTranslations("mobile.signIn");
  const common = useTranslations("mobile.common");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError(t("emailInvalid"));
    setBusy(true);
    setError("");
    try {
      await requestCode(email.trim());
      setStep("code");
      setCode("");
    } catch {
      setError(common("cantReach"));
    }
    setBusy(false);
  }

  async function check() {
    setBusy(true);
    setError("");
    try {
      await verifyCode(email.trim(), code);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : common("cantReach"));
    }
    setBusy(false); // also after an accepted code: this screen stays when the network fails right after it
  }

  /** The phone may still hold a good session (or have just got one, its code now used up): ask Caterly again instead of asking for a new code. */
  async function retry() {
    setBusy(true);
    await reload();
    setBusy(false);
  }

  return (
    <SafeAreaView style={[styles.page, styles.padded]}>
      <Text style={styles.brand}>{common("appName")}</Text>
      <View style={styles.card}>
        <Text style={styles.title}>{t("title")}</Text>
        {notice ? <Text style={styles.warn}>{notice}</Text> : null}
        {offline ? <Button label={common("retry")} onPress={retry} disabled={busy} secondary /> : null}
        {step === "email" ? (
          <>
            <Text style={styles.detail}>{t("emailIntro")}</Text>
            <Text style={styles.label} nativeID="email-label">{t("email")}</Text>
            <TextInput accessibilityLabelledBy="email-label" aria-label={t("email")} style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" onSubmitEditing={send} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? t("sending") : t("send")} onPress={send} disabled={busy} />
          </>
        ) : (
          <>
            <Text style={styles.detail}>{t("codeIntro", { email: email.trim() })}</Text>
            <Text style={styles.label} nativeID="code-label">{t("code")}</Text>
            <TextInput accessibilityLabelledBy="code-label" aria-label={t("code")} style={[styles.input, styles.codeInput]} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} onSubmitEditing={check} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? t("submitting") : t("submit")} onPress={check} disabled={busy || code.length !== 6} />
            <View style={styles.row}>
              <Pressable accessibilityRole="button" onPress={send} disabled={busy} style={styles.link}>
                <Text style={styles.linkText}>{t("resend")}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => (setStep("email"), setError(""))} style={styles.link}>
                <Text style={styles.linkText}>{t("otherEmail")}</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

/** The start screen: signed-in people go straight to the tabs; everyone else signs in or is told why they can't use the app. */
export default function Start() {
  const { state, signOut, reload } = useAuth();
  const t = useTranslations("mobile.noAccess");
  const signIn = useTranslations("mobile.signIn");
  const common = useTranslations("mobile.common");

  if (state.status === "loading") {
    return (
      <SafeAreaView style={[styles.page, styles.center]}>
        <ActivityIndicator color="#c2410c" />
      </SafeAreaView>
    );
  }

  if (state.status === "signedIn") return <Redirect href="/dashboard" />;

  if (state.status === "signedOut") {
    const offline = state.reason === "offline";
    return <SignIn offline={offline} notice={state.reason === "signedOut" ? signIn("signedOut") : offline ? common("cantReach") : undefined} />;
  }

  // Owners see why; everyone else is told who can fix it (plan, Phase 1 step 3). A locked business's wording comes from Caterly, by role. Plain text, no
  // link to any payment page (plan decision 7).
  return (
    <SafeAreaView style={[styles.page, styles.padded]}>
      <Text style={styles.brand}>{common("appName")}</Text>
      <View style={styles.card}>
        <Text style={styles.title}>{t("title")}</Text>
        <Text style={styles.detail}>{state.code === "organization_locked" ? state.message : t("askAdmin", { message: state.message })}</Text>
        <Button label={t("checkAgain")} onPress={reload} />
        <Button label={common("signOut")} onPress={signOut} secondary />
      </View>
    </SafeAreaView>
  );
}
