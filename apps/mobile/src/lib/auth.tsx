import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, createApi } from "./api";
import { CATERLY_URL } from "./config";
import { savedLocation, tokens } from "./tokens";

/** Caterly's `GET /me` (src/app/api/mobile/v1/me/route.ts). */
export type Me = {
  user: { id: string; name: string; email: string };
  organization: { id: string; name: string };
  role: string;
  location: { enabled: boolean; locationId: string | null; locked: boolean; canSwitch: boolean; options: { id: string; name: string }[] };
};
type State =
  | { status: "loading" }
  | { status: "signedOut"; message?: string }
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
  const api = useMemo(() => createApi({ baseUrl: CATERLY_URL, fetch, tokens, location: savedLocation, onSignedOut: () => setState({ status: "signedOut", message: "You were signed out. Sign in again." }) }), []);

  const reload = useCallback(async () => {
    if (!(await tokens.get())) return setState({ status: "signedOut" });
    try {
      setState({ status: "signedIn", me: await api.get<Me>("/me") });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) setState({ status: "noAccess", code: e.code, message: e.message });
      else if (!(e instanceof ApiError && e.status === 401)) setState({ status: "signedOut", message: "Can't reach Caterly. Check your connection and try again." });
    }
  }, [api]);

  useEffect(() => void reload(), [reload]);

  const requestCode = useCallback(async (email: string) => {
    await api.post("/auth/code", { email });
  }, [api]);

  const verifyCode = useCallback(async (email: string, code: string) => {
    const { token } = await api.post<{ token: string }>("/auth/verify", { email, code });
    await tokens.set(token);
    await reload();
  }, [api, reload]);

  const signOut = useCallback(async () => {
    await api.post("/auth/sign-out").catch(() => undefined); // signed out here either way
    await Promise.all([tokens.clear(), savedLocation.clear()]);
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
