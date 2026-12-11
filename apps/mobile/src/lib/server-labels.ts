// No use-intl import here, so Jest (which can't load that ESM package) can test this file; the hook is in use-server-labels.ts.
export type Translate = ((key: string) => string) & { has: (key: string) => boolean };
type Format = { dateTime: (date: Date, options: { month: "short"; year: "numeric"; timeZone: string }) => string };

/**
 * Labels the server builds in English, shown from their codes in the person's language (languages plan, Part 2). Each takes the server's own
 * label as `fallback`, shown for a code this build doesn't know yet (a new category added on the server), so a raw key never appears.
 */
export function serverLabels(t: Translate, format: Format, locale: string) {
  const english = locale.startsWith("en");
  const pick = (catalog: string) => (code: string, fallback: string) => (t.has(`${catalog}.${code}`) ? t(`${catalog}.${code}`) : fallback);
  return {
    meal: pick("mealType"),
    expenseCategory: pick("expenseCategory"),
    receivableBucket: pick("receivableBucket"),
    payableBucket: pick("payableBucket"),
    visitDevice: pick("visitDevice"),
    orderChannel: pick("orderChannel"),
    /** null = a journey with no recorded visit ("Before tracking"). */
    visitSource: (code: string | null, fallback: string) => pick("visitSource")(code ?? "BEFORE_TRACKING", fallback),
    unknownWebsite: () => t("visitSource.UNKNOWN_WEBSITE"),
    /** "2026-12" as the short month and year, the 1st of that month in UTC (the same day on every phone). */
    month: (key: string, fallback: string) => {
      // English keeps the server's text word for word: a phone's own Intl can spell en-IN months differently (older Android: "Sep" for "Sept").
      if (english) return fallback;
      const match = /^(\d{4})-(\d{2})$/.exec(key);
      const [y, m] = match ? [Number(match[1]), Number(match[2])] : [0, 0];
      return m >= 1 && m <= 12 ? format.dateTime(new Date(Date.UTC(y, m - 1, 1)), { month: "short", year: "numeric", timeZone: "UTC" }) : fallback;
    },
  };
}
