import { allowedLocales, isLocale } from "@platterly/messages";
import { prisma } from "@/lib/db";
import { requireActiveOrganization } from "@/lib/auth/require-session";
import { mobileError, mobileRoute } from "@/modules/mobile-api/route";

export const dynamic = "force-dynamic";

/**
 * `{ locale }`: the app's language pick (languages plan, Part B, L3). It is saved on the person, the same value the web's language menu
 * saves, so the web follows the app and the app follows the web. Only a language Caterly offers here is accepted (English alone on live).
 */
export const PUT = mobileRoute(async (request: Request) => {
  const { session } = await requireActiveOrganization({ allowLocked: true });
  const locale = ((await request.json().catch(() => null)) as { locale?: unknown } | null)?.locale;
  if (!isLocale(locale) || !allowedLocales(process.env.NODE_ENV === "production").includes(locale)) return mobileError(422, "invalid_locale", "That language isn't available.");
  await prisma.user.update({ where: { id: session.user.id }, data: { locale } });
  return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
});
