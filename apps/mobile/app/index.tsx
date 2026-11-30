import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError } from "@/lib/api";
import { useAuth, type Me } from "@/lib/auth";
import { ACCOUNT_URL } from "@/lib/config";

const roleLabel: Record<string, string> = { owner: "Owner", manager: "Manager", staff: "Staff", kitchen: "Kitchen", inventoryTeam: "Inventory team", accounts: "Accounts", salesEvents: "Sales & events" };

/** Email, then the 6-digit code Caterly sends by email (and WhatsApp). */
function SignIn({ notice }: { notice?: string }) {
  const { requestCode, verifyCode } = useAuth();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter the email you use for Caterly.");
    setBusy(true);
    setError("");
    try {
      await requestCode(email.trim());
      setStep("code");
      setCode("");
    } catch {
      setError("Can't reach Caterly. Check your connection and try again.");
    }
    setBusy(false);
  }

  async function check() {
    setBusy(true);
    setError("");
    try {
      await verifyCode(email.trim(), code);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Can't reach Caterly. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <Text style={styles.brand}>Caterly</Text>
      <View style={styles.card}>
        <Text style={styles.title}>Sign in to your kitchen</Text>
        {notice ? <Text style={styles.warn}>{notice}</Text> : null}
        {step === "email" ? (
          <>
            <Text style={styles.detail}>Enter your email. We'll send you a 6-digit code.</Text>
            <Text style={styles.label} nativeID="email-label">Email</Text>
            <TextInput accessibilityLabelledBy="email-label" aria-label="Email" style={styles.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" inputMode="email" onSubmitEditing={send} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? "Sending…" : "Send code"} onPress={send} disabled={busy} />
          </>
        ) : (
          <>
            <Text style={styles.detail}>If {email.trim()} has a Caterly account, we sent a code to it, and to WhatsApp when that's set up. It's valid for 10 minutes.</Text>
            <Text style={styles.label} nativeID="code-label">Code</Text>
            <TextInput accessibilityLabelledBy="code-label" aria-label="Code" style={[styles.input, styles.codeInput]} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" inputMode="numeric" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={6} onSubmitEditing={check} />
            {error ? <Text style={styles.error}>{error}</Text> : null}
            <Button label={busy ? "Signing in…" : "Sign in"} onPress={check} disabled={busy || code.length !== 6} />
            <View style={styles.row}>
              <Pressable accessibilityRole="button" onPress={send} disabled={busy} style={styles.link}>
                <Text style={styles.linkText}>Send a new code</Text>
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => (setStep("email"), setError(""))} style={styles.link}>
                <Text style={styles.linkText}>Use another email</Text>
              </Pressable>
            </View>
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

export default function Home() {
  const { state, signOut, reload } = useAuth();

  if (state.status === "loading") {
    return (
      <SafeAreaView style={[styles.page, styles.center]}>
        <ActivityIndicator color="#c2410c" />
      </SafeAreaView>
    );
  }

  if (state.status === "signedOut") return <SignIn notice={state.message} />;

  if (state.status === "noAccess") {
    // Owners see why; everyone else is told who can fix it (plan, Phase 1 step 3). A locked business's wording comes from Caterly, by role. Plain text, no
    // link to any payment page (plan decision 7).
    return (
      <SafeAreaView style={styles.page}>
        <Text style={styles.brand}>Caterly</Text>
        <View style={styles.card}>
          <Text style={styles.title}>You can't use Caterly right now</Text>
          <Text style={styles.detail}>{state.code === "organization_locked" ? state.message : `${state.message} Ask your Admin.`}</Text>
          <Button label="Check again" onPress={reload} />
          <Button label="Sign out" onPress={signOut} secondary />
        </View>
      </SafeAreaView>
    );
  }

  const { me } = state;
  return (
    <SafeAreaView style={styles.page}>
      <Text style={styles.brand}>Caterly</Text>
      <View style={styles.card}>
        <Text style={styles.label}>Signed in as</Text>
        <Text style={styles.title}>{me.user.name}</Text>
        <Text style={styles.detail}>{me.user.email}</Text>
        <Text style={styles.detail}>
          {me.organization.name} · {roleLabel[me.role] ?? me.role}
        </Text>
        {me.location.enabled ? <Location location={me.location} /> : null}
        <Button label="Sign out" onPress={signOut} secondary />
        <Pressable accessibilityRole="link" onPress={() => WebBrowser.openBrowserAsync(`${ACCOUNT_URL}/profile`)} style={styles.link}>
          <Text style={styles.linkText}>Delete my account</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

/** Which location the lists show. The owner switches (like the web header's switcher); anyone else just sees theirs. */
function Location({ location }: { location: Me["location"] }) {
  const { switchLocation } = useAuth();
  const current = location.options.find((o) => o.id === location.locationId)?.name ?? "All locations";
  if (!location.canSwitch) return <Text style={styles.detail}>Location: {current}</Text>;
  const choices = [{ id: null, name: "All locations" }, ...location.options];
  return (
    <View accessibilityRole="radiogroup" aria-label="Location" style={styles.choices}>
      <Text style={styles.label}>Location</Text>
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

function Button({ label, onPress, secondary, disabled }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.buttonSecondary, disabled && styles.buttonDisabled]}>
      <Text style={[styles.buttonText, secondary && styles.buttonTextSecondary]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#fff8f2", padding: 20, gap: 20 },
  center: { alignItems: "center", justifyContent: "center" },
  brand: { fontSize: 28, fontWeight: "700", color: "#c2410c" },
  card: { backgroundColor: "#ffffff", borderRadius: 12, padding: 16, gap: 8, borderWidth: 1, borderColor: "#e5e7eb" },
  label: { fontSize: 14, color: "#475569" },
  title: { fontSize: 20, fontWeight: "600", color: "#0f172a" },
  detail: { fontSize: 15, color: "#475569" },
  warn: { fontSize: 14, color: "#b45309" },
  error: { fontSize: 14, color: "#dc2626" },
  input: { borderWidth: 1, borderColor: "#878d98", borderRadius: 10, minHeight: 48, paddingHorizontal: 12, fontSize: 16, color: "#0f172a", backgroundColor: "#ffffff" },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
  row: { flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap" },
  buttonDisabled: { opacity: 0.5 },
  button: { marginTop: 8, backgroundColor: "#c2410c", borderRadius: 10, minHeight: 48, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  buttonSecondary: { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#c2410c" },
  buttonText: { color: "#ffffff", fontSize: 16, fontWeight: "600" },
  buttonTextSecondary: { color: "#c2410c" },
  choices: { gap: 8, marginTop: 8 },
  choice: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: "#878d98", paddingHorizontal: 12, justifyContent: "center" },
  choiceSelected: { borderColor: "#c2410c", backgroundColor: "#fff1e6" },
  choiceText: { fontSize: 16, color: "#0f172a" },
  choiceTextSelected: { color: "#c2410c", fontWeight: "600" },
  link: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  linkText: { color: "#475569", fontSize: 14, textDecorationLine: "underline" },
});
