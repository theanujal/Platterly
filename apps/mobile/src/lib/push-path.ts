/**
 * The screen a tapped push opens. Caterly sends web paths (`/orders/{id}`, `/kitchen-dashboard/{id}`, `/dashboard`); the app's routes mirror them.
 * Anything else, including another site's address, opens Alerts. The screen itself still asks Caterly, which checks access as for any request.
 */
export function appPathFor(url: unknown): string {
  if (typeof url !== "string") return "/notifications";
  if (url === "/dashboard") return url;
  return /^\/(orders|kitchen-dashboard)\/[A-Za-z0-9_-]+$/.test(url) ? url : "/notifications";
}
