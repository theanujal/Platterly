import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { allowedLocales, fallbackFrom, overlay, type Tree } from "@platterly/messages";
import en from "../../packages/messages/en.json";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db";
import { localeForRequest } from "@/i18n/resolve";
import { getTenantTimeZone } from "@/lib/settings/timezone";
import { DEFAULT_TIME_ZONE } from "@/lib/time/timezone";

/** The signed-in kitchen's time zone; India when signed out (customer links pass their kitchen's zone themselves) or before a kitchen is active. */
async function kitchenTimeZone(): Promise<string> {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  const organizationId = session?.session.activeOrganizationId;
  return organizationId ? getTenantTimeZone(organizationId) : DEFAULT_TIME_ZONE;
}

/**
 * The language of every Caterly page (languages plan, Part B; no locale in the URL). Signed-out pages (storefront, customer links, sign-in)
 * must render too, so this reads the session without `requireSession`, which would redirect.
 */
export default getRequestConfig(async () => {
  const [locale, timeZone] = await Promise.all([
    localeForRequest(allowedLocales(process.env.NODE_ENV === "production"), async () => {
      const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
      const session = await auth.api.getSession({ headers: requestHeaders }).catch(() => null);
      const saved = session ? (await prisma.user.findUnique({ where: { id: session.user.id }, select: { locale: true } }))?.locale : null;
      return { saved, cookie: cookieStore.get("NEXT_LOCALE")?.value, acceptLanguage: requestHeaders.get("accept-language") };
    }),
    kitchenTimeZone(),
  ]);
  const translated: Tree = locale === "en" ? {} : await import(`../../packages/messages/${locale}.json`).then((m) => m.default as Tree, () => ({}));
  return {
    locale,
    messages: overlay(en as Tree, translated),
    // The signed-in kitchen's zone (W3), read by getTimeZone()/useTimeZone(); calendar days still format in UTC through dateOnly.
    timeZone,
    // A key no catalog could format shows its English text, never a blank or a raw key.
    getMessageFallback: fallbackFrom(en as Tree),
  };
});
