import { isLocale, type Locale } from "@platterly/messages";

/** The languages an `Accept-Language` header asks for, best first; broken parts are skipped and `q=0` means "not this one". */
function browserLanguages(header: string | null): string[] {
  return (header ?? "")
    .split(",")
    .map((part) => {
      const [tag, ...params] = part.trim().split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      const weight = q === undefined ? 1 : Number(q.slice(2));
      return { language: tag.trim().split("-")[0].toLowerCase(), weight };
    })
    .filter((x) => x.language && Number.isFinite(x.weight) && x.weight > 0)
    .sort((a, b) => b.weight - a.weight)
    .map((x) => x.language);
}

/**
 * The language a request is shown in (languages plan, Part B): the person's saved choice, else the `NEXT_LOCALE` cookie, else the browser's
 * best match, else English. Only `allowed` languages are ever returned, so one taken out of the ready list falls back to English.
 */
export function resolveLocale(input: { saved: string | null | undefined; cookie: string | undefined; acceptLanguage: string | null }, allowed: readonly Locale[]): Locale {
  const ok = (value: unknown): value is Locale => isLocale(value) && allowed.includes(value);
  if (ok(input.saved)) return input.saved;
  if (ok(input.cookie)) return input.cookie;
  return browserLanguages(input.acceptLanguage).find(ok) ?? "en";
}

/**
 * `resolveLocale` for one request, reading the session and headers only when there is a choice to make: with one language offered (the
 * live site until a translation is ready) a page costs no extra session or database lookup.
 */
export async function localeForRequest(allowed: readonly Locale[], read: () => Promise<Parameters<typeof resolveLocale>[0]>): Promise<Locale> {
  return allowed.length === 1 ? allowed[0] : resolveLocale(await read(), allowed);
}
