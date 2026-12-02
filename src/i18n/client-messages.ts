/** The namespaces client components translate with. Everything else stays on the server, so the app-only `mobile` keys never reach a page. */
export const CLIENT_NAMESPACES = ["common", "shell", "pages", "orderStatus", "kitchenStage", "menuApprovalStatus"] as const;

/** The messages the browser gets: only {@link CLIENT_NAMESPACES}, already overlaid on English by the request config, so no key shows raw. */
export function clientMessages(all: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(CLIENT_NAMESPACES.filter((ns) => ns in all).map((ns) => [ns, all[ns]]));
}
