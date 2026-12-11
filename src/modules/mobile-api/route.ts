import "server-only";
import { userMessage } from "@/lib/errors";
import { getURLFromRedirectError } from "next/dist/client/components/redirect";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import { getAccessFallbackHTTPStatus, isHTTPAccessFallbackError } from "next/dist/client/components/http-access-fallback/http-access-fallback";

type ErrorCode = "signed_out" | "organization_locked" | "organization_suspended" | "no_organization" | "forbidden" | "not_found";

export const mobileError = (status: number, code: ErrorCode | string, message: string) => Response.json({ error: { code, message } }, { status, headers: { "cache-control": "no-store" } });

/** Where a web helper's redirect would have sent a browser, as the app's error. Anything unexpected is refused, never followed. */
function fromRedirect(path: string): Response {
  if (path === "/") return mobileError(401, "signed_out", "Your session has ended. Sign in again.");
  if (path === "/plan-ended") return mobileError(403, "organization_locked", "This business's plan has ended.");
  if (path === "/business-suspended") return mobileError(403, "organization_suspended", "This business is suspended or closed. Contact the Platterly team.");
  if (path.startsWith("/invitations/") || path === "/kitchenlogin/setting-up") return mobileError(403, "no_organization", "You are not part of a business yet.");
  return mobileError(403, "forbidden", "You can't do this.");
}

/**
 * Every `/api/mobile/v1` route goes through this (mobile plan, decision 2). The handlers call the web's own helpers (`requireActiveOrganization`,
 * `requirePermission`, …) unchanged; their Next interrupts (redirect, forbidden, notFound) are caught here and answered as JSON, which an app can read.
 * Any other error is rethrown, so Next logs it and answers 500 as for any route.
 */
export function mobileRoute<C>(handler: (request: Request, context: C) => Promise<Response>) {
  return async (request: Request, context: C): Promise<Response> => {
    try {
      return await handler(request, context);
    } catch (error) {
      if (isRedirectError(error)) return fromRedirect(new URL(getURLFromRedirectError(error), "http://x").pathname);
      if (isHTTPAccessFallbackError(error)) {
        const status = getAccessFallbackHTTPStatus(error);
        return status === 404 ? mobileError(404, "not_found", "Not found.") : status === 401 ? fromRedirect("/") : mobileError(403, "forbidden", "You can't do this.");
      }
      throw error;
    }
  };
}

/** A shared change refused the request (a rule, a status, a bad value): 422 with the same message the web action shows. */
export const refused = (error: unknown) => mobileError(422, "refused", userMessage(error, "Something went wrong."));
