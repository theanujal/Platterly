import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { allowedLocales } from "@platterly/messages";
import en from "../../packages/messages/en.json";
import { auth } from "@/lib/auth/auth";
import { prisma } from "@/lib/db";
import { localeForRequest } from "@/i18n/resolve";

type Tree = { [key: string]: string | Tree };

/** `base` with every message `over` has laid on top, so a key a translation lacks still has its English text. */
function overlay(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const below = out[key];
    out[key] = typeof value === "object" && typeof below === "object" ? overlay(below, value) : value;
  }
  return out;
}

/** The English text for a key no catalog could format (never a blank or a raw key, unless English lacks it too). */
function englishFor(path: string): string {
  const found = path.split(".").reduce<string | Tree | undefined>((node, part) => (typeof node === "object" ? node[part] : undefined), en as Tree);
  return typeof found === "string" ? found : path;
}

/**
 * The language of every Caterly page (languages plan, Part B; no locale in the URL). Signed-out pages (storefront, customer links, sign-in)
 * must render too, so this reads the session without `requireSession`, which would redirect.
 */
export default getRequestConfig(async () => {
  const locale = await localeForRequest(allowedLocales(process.env.NODE_ENV === "production"), async () => {
    const [requestHeaders, cookieStore] = await Promise.all([headers(), cookies()]);
    const session = await auth.api.getSession({ headers: requestHeaders }).catch(() => null);
    const saved = session ? (await prisma.user.findUnique({ where: { id: session.user.id }, select: { locale: true } }))?.locale : null;
    return { saved, cookie: cookieStore.get("NEXT_LOCALE")?.value, acceptLanguage: requestHeaders.get("accept-language") };
  });
  const translated: Tree = locale === "en" ? {} : await import(`../../packages/messages/${locale}.json`).then((m) => m.default as Tree, () => ({}));
  return {
    locale,
    messages: overlay(en as Tree, translated),
    // The business runs in India; day-only dates are stored as UTC midnight and keep formatting with their own timeZone option.
    timeZone: "Asia/Kolkata",
    getMessageFallback: ({ namespace, key }) => englishFor(namespace ? `${namespace}.${key}` : key),
  };
});
