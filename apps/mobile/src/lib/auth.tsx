import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, createApi } from "./api";
import { CATERLY_URL } from "./config";
import { kitchenMoney } from "./money";
import { queryClient } from "./query";
import { savedLocation, tokens } from "./tokens";

/** Caterly's `GET /me` (src/app/api/mobile/v1/me/route.ts). */
export type Me = {
  /** `locale`: the saved language (shared with the web), null until the person picks one. */
  user: { id: string; name: string; email: string; locale: string | null };
  /** `countryCode`, `currency`: the kitchen's (W2); missing from an older server. */
  organization: { id: string; name: string; countryCode?: string; currency?: string };
  role: string;
  location: { enabled: boolean; locationId: string | null; locked: boolean; canSwitch: boolean; options: { id: string; name: string }[] };
  /**
   * Which tabs to show (the web's orders:view and kitchen:view), whether an order's staff can be opened (staffing:view), the Team list (users:view),
   * the Stock tab (inventory:view), and the Finance (expenses:view) and Reports (reports:view) buttons.
   */
  can: { orders: boolean; kitchen: boolean; staffing: boolean; team: boolean; stock: boolean; finance: boolean; reports: boolean };
  /** The kitchen's time zone (W3 Task 6); missing from a server older than W3. */
  timeZone?: string;
};
type State =
  | { status: "loading" }
  | { status: "signedOut"; reason?: "signedOut" | "offline" }
  | { status: "noAccess"; code: string; message: string }
  | { status: "signedIn"; me: Me };

type Auth = {
  state: State;
  api: ReturnType<typeof createApi>;
  /** Sign-in by code (mobile plan decision 1, revised 2026-11-30): Caterly sends a 6-digit code by email (and WhatsApp). */
  requestCode(email: string): Promise<void>;
  /** Signs in with the code; a wrong or expired code throws the server's message (ApiError). */
  verifyCode(email: string, code: string): Promise<void>;
  signOut(): Promise<void>;
  reload(): Promise<void>;
  /** Owner only: look at one location, or all (null). */
  switchLocation(locationId: string | null): Promise<void>;
};

const Ctx = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: "loading" });
  const api = useMemo(() => createApi({ baseUrl: CATERLY_URL, fetch, tokens, location: savedLocation, onSignedOut: () => (queryClient.clear(), setState({ status: "signedOut", reason: "signedOut" })) }), []);

  const reload = useCallback(async () => {
    if (!(await tokens.get())) return setState({ status: "signedOut" });
    try {
      setState({ status: "signedIn", me: await api.get<Me>("/me") });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setState({ status: "noAccess", code: e.code, message: e.message });
      else if (!(e instanceof ApiError && e.status === 401)) setState({ status: "signedOut", reason: "offline" });
    }
  }, [api]);

  // reload sets state only after awaiting the stored token, never synchronously in the effect.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => void reload(), [reload]);

  const requestCode = useCallback(async (email: string) => {
    await api.post("/auth/code", { email });
  }, [api]);

  const verifyCode = useCallback(async (email: string, code: string) => {
    const { token } = await api.post<{ token: string }>("/auth/verify", { email, code });
    await tokens.set(token);
    queryClient.clear(); // a network failure also leads to the sign-in screen, with the last person's data still in memory
    await reload();
  }, [api, reload]);

  const signOut = useCallback(async () => {
    await api.post("/auth/sign-out").catch(() => undefined); // signed out here either way
    await Promise.all([tokens.clear(), savedLocation.clear()]);
    queryClient.clear(); // never show the next person this one's orders
    setState({ status: "signedOut" });
  }, [api]);

  const switchLocation = useCallback(async (locationId: string | null) => {
    await (locationId ? savedLocation.set(locationId) : savedLocation.clear());
    await reload();
  }, [reload]);

  return <Ctx.Provider value={{ state, api, requestCode, verifyCode, signOut, reload, switchLocation }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const value = useContext(Ctx);
  if (!value) throw new Error("useAuth outside AuthProvider");
  return value;
}

/** The kitchen's time zone for dates and "today"; India until /me says otherwise (as the web's getTenantTimeZone). */
export function useKitchenZone() {
  const { state } = useAuth();
  return (state.status === "signedIn" && state.me.timeZone) || "Asia/Kolkata";
}

/** The kitchen's country code from /me (W2); undefined (India) from an older server or before sign-in. */
export function useKitchenCountry() {
  const { state } = useAuth();
  return state.status === "signedIn" ? state.me.organization.countryCode : undefined;
}

/** The kitchen's currency and number locale (W4); India until /me says otherwise. */
export function useKitchenMoney() {
  const { state } = useAuth();
  return kitchenMoney(state.status === "signedIn" ? state.me : undefined);
}
