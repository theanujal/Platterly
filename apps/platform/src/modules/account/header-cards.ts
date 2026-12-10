import { loadAccountProductCards } from "./product-cards";
import type { AccountProductCard } from "./types";

/**
 * The product names the marketing site's header shows, from Ops, kept for a few minutes so a page view by a signed-in visitor does not mean a call to Ops (Sharath, 2026-11-19).
 * A rename in Ops shows up within `ttl`. If Ops cannot be read, the last good names are kept (or none, and the header uses its built-in names) and Ops is left alone for
 * `retry` before the next attempt, so an Ops outage is not made worse by public traffic. One load at a time: callers that arrive during a load share it.
 */
export const CARDS_TTL_MS = 5 * 60_000;
export const CARDS_RETRY_MS = 30_000;

export function makeCardsCache(load: typeof loadAccountProductCards = loadAccountProductCards, ttl = CARDS_TTL_MS, retry = CARDS_RETRY_MS, now: () => number = Date.now) {
  let state: { cards: AccountProductCard[]; until: number } | null = null;
  let loading: Promise<AccountProductCard[]> | null = null;
  return (): Promise<AccountProductCard[]> => {
    if (state && now() < state.until) return Promise.resolve(state.cards);
    loading ??= (async () => {
      try {
        const result = await load();
        if (result.status === "ok") {
          state = { cards: result.cards, until: now() + ttl };
          return state.cards;
        }
      } catch {
        /* treated like an unavailable Ops */
      }
      state = { cards: state?.cards ?? [], until: now() + retry };
      return state.cards;
    })().finally(() => {
      loading = null;
    });
    return loading;
  };
}

/** The one cache the header endpoint uses (per server process). */
export const headerCards = makeCardsCache();
