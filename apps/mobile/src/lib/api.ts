/** A refusal from Caterly's mobile API: `{ error: { code, message } }` (src/modules/mobile-api/route.ts). */
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

type Deps = {
  baseUrl: string;
  fetch: typeof fetch;
  tokens: { get(): Promise<string | null>; clear(): Promise<void> };
  /** The owner's chosen location (Caterly checks it and ignores it for anyone else). */
  location: { get(): Promise<string | null> };
  /** Called once per 401: the token is gone (signed out elsewhere, removed from the team, expired). */
  onSignedOut: () => void;
};

/** Every call to `/api/mobile/v1` goes through here: bearer token on, JSON back, a 401 signs the app out. */
export function createApi({ baseUrl, fetch, tokens, location, onSignedOut }: Deps) {
  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const [token, locationId] = await Promise.all([tokens.get(), location.get()]);
    const headers = new Headers(init.headers);
    if (token) headers.set("authorization", `Bearer ${token}`);
    if (locationId) headers.set("x-caterly-location", locationId);
    if (init.body) headers.set("content-type", "application/json");
    const res = await fetch(new URL(`/api/mobile/v1${path}`, baseUrl).toString(), { ...init, headers });
    const body = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    if (res.ok) return body as T;
    if (res.status === 401) {
      await tokens.clear();
      onSignedOut();
    }
    throw new ApiError(res.status, body?.error?.code ?? "server_error", body?.error?.message ?? "Something went wrong. Try again.");
  }
  return {
    get: <T>(path: string) => request<T>(path),
    post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) }),
    put: <T>(path: string, body: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
    delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
  };
}
