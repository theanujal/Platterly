import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { ROOT_DOMAIN, hostKind, requestHost, trustedOrigins } from "@/lib/routing/hosts";

/**
 * The Content-Security-Policy for one request (security F11; node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md). Scripts run only
 * with this request's nonce, which Next puts on its own scripts; `strict-dynamic` lets them add Razorpay's checkout.js. Inline `style={}` and next/font
 * need 'unsafe-inline' styles. Pictures come from Platterly's own hosts: the drawer shows the Account's photo on every host, and sign-in shows the
 * product's registered logo from the product's host (catering.platterly.in). Forms may land on any Platform host: sign-out redirects on to auth.* to sign in.
 */
function contentSecurityPolicy(nonce: string): string {
  const dev = process.env.NODE_ENV === "development";
  const platform = trustedOrigins().join(" ");
  const siblings = ROOT_DOMAIN.startsWith("localhost") ? "http://*.localhost:*" : `https://*.${ROOT_DOMAIN}`;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // The phone field's country flags are linked from react-phone-number-input's default flag host (bundling them all costs 44 kB gzip).
    `img-src 'self' data: blob: ${siblings} https://purecatamphetamine.github.io`,
    "font-src 'self'",
    `connect-src 'self' ${platform} https://*.razorpay.com`,
    "frame-src https://api.razorpay.com https://checkout.razorpay.com",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${platform}`,
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * One app, three hosts (see `lib/routing/hosts.ts`). A bare or unknown host (plain `localhost`, an IP, a look-alike) serves
 * nothing and is never redirected: it answers 404 for every path except the uptime check `/api/health`.
 */
export function proxy(request: NextRequest) {
  const kind = hostKind(requestHost(request.headers));
  if (kind === "other" && request.nextUrl.pathname !== "/api/health") return new NextResponse("Not found", { status: 404 });
  const csp = contentSecurityPolicy(Buffer.from(crypto.randomUUID()).toString("base64"));
  // On the request too: Next reads the nonce from it while rendering.
  const headers = new Headers(request.headers);
  headers.set("content-security-policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("content-security-policy", csp);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
