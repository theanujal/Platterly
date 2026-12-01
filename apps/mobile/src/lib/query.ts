import { focusManager, QueryClient } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";
import { ApiError } from "./api";

// Coming back to the app refetches what is stale (TanStack Query's React Native recipe; the browser does this by itself on web).
if (Platform.OS !== "web") AppState.addEventListener("change", (state) => focusManager.setFocused(state === "active"));

/** A refusal from Caterly (4xx) is an answer, not a network blip: only network failures are retried. */
export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: (count, error) => !(error instanceof ApiError) && count < 2 } },
});
