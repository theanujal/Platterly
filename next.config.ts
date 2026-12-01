import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";
import { RESERVED_PATH_SEGMENTS } from "./src/lib/routing/reserved-words";

// Chunk 12 — the public storefront is meant to be embedded on a caterer's own
// website (Settings -> Integration -> Iframe), but nothing else in the app
// should ever render inside someone else's page (clickjacking on the admin
// panel, login and Super Admin). So framing is denied everywhere by default
// and re-allowed for exactly two things: the storefront root `/{slug}` (any
// single path segment that isn't one of the app's own reserved routes) and
// the order flow under `/{slug}/plan/...`. Later rules win for the same key.
const reservedAlternation = RESERVED_PATH_SEGMENTS.map((segment) => segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");

// Chunk 17.3 — headers sent on every response. HSTS is ignored over plain http (local dev) and applies once the
// app is served over https. A full script CSP is deliberately not set yet: Next's inline bootstrap scripts, Razorpay
// Checkout and Google Fonts need a nonce-based policy, which is a separate piece of work.
export const SECURITY_HEADERS = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), usb=(), bluetooth=(), interest-cohort=()" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Image uploads (logo, food items, menus, add-ons, event types, inventory) go through
  // Server Actions as multipart form data. The default 1MB body limit rejected any photo
  // over 1MB with "Body exceeded 1 MB limit". The app's own rule is 4MB per image
  // (catalog-image.ts, logos, ImageDropzone), so the body limit sits just above it to
  // leave room for the rest of the form.
  experimental: {
    // Lets `forbidden()` render src/app/forbidden.tsx (a "no access" page) instead of a 500.
    authInterrupts: true,
    serverActions: { bodySizeLimit: "5mb" },
    agentUpgrade: "security",
  },
  // Default "bottom-left" sits exactly on top of the new sidebar's footer
  // (Sign out button) — moved out of the way rather than disabling the dev
  // indicator entirely. Caught by a real Playwright click hang: Next's own
  // <nextjs-portal> intercepted pointer events meant for Sign out.
  // Each product and the ops admin are served from their own `*.localhost` host in dev.
  allowedDevOrigins: ["*.localhost"],
  devIndicators: {
    position: "bottom-right",
  },
  async headers() {
    return [
      { source: "/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'self'" }, ...SECURITY_HEADERS] },
      {
        source: `/:tenantSlug((?!(?:${reservedAlternation})$)[^/]+)`,
        headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }],
      },
      { source: "/:tenantSlug/plan/:path*", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors *" }] },
      // Dev only: the mobile app's Expo web preview (localhost:8081, the 375 px checks) calls the mobile API cross-origin. The phone app needs no CORS.
      ...(process.env.NODE_ENV === "production"
        ? []
        : [{
            source: "/api/mobile/:path*",
            headers: [
              { key: "Access-Control-Allow-Origin", value: "http://localhost:8081" },
              { key: "Access-Control-Allow-Methods", value: "GET, POST, PUT, DELETE, OPTIONS" },
              { key: "Access-Control-Allow-Headers", value: "authorization, content-type, x-caterly-location" },
            ],
          }]),
    ];
  },
};

// Source maps for readable error stacks are uploaded to Sentry only when a build has SENTRY_AUTH_TOKEN (the production build);
// every other build (dev, CI, local) is the plain config, so error monitoring can never get in the way.
// next-intl reads each request's language from src/i18n/request.ts (languages plan, Part B; no locale in the URL).
const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default process.env.SENTRY_AUTH_TOKEN
  ? withSentryConfig(withNextIntl(nextConfig), { org: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, silent: true, telemetry: false, sourcemaps: { deleteSourcemapsAfterUpload: true } })
  : withNextIntl(nextConfig);
