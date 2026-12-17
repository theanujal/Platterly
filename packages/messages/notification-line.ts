type Params = Record<string, string | number>;
type Translate = { (key: string, params?: Params): string; has(key: string): boolean };

/**
 * What a notification message is formatted with, the one copy for web, push and app: dates (`YYYY-MM-DD`, stored as UTC midnight)
 * written out in the locale, and a duty code turned into the locale's duty word (an unknown code stays as it is). Throws on a bad date.
 */
export function displayParams(t: Translate, locale: string, params: Params): Params {
  const dateFormat = new Intl.DateTimeFormat(`${locale}-IN`, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const shown: Params = {};
  for (const [name, value] of Object.entries(params)) {
    if (name.endsWith("Date") && value !== "none") shown[name] = dateFormat.format(new Date(`${value}T00:00:00Z`));
    else if (name === "duty" && t.has(`notifications.duty.${value}`)) shown[name] = t(`notifications.duty.${value}`);
    else shown[name] = value;
  }
  return shown;
}

/**
 * The bell line of one notification in the reader's language. A row without a key (written before keys existed), an English
 * reader, or a key this build has no text for shows the stored English `title`/`message`, never a raw key.
 */
export function notificationLine(
  t: Translate,
  locale: string,
  item: { title: string; message: string; textKey?: string | null; textParams?: Params | null },
): { title: string; message: string } {
  const { textKey } = item;
  if (locale === "en" || !textKey || !item.textParams || !t.has(`notifications.${textKey}.title`) || !t.has(`notifications.${textKey}.message`)) {
    return { title: item.title, message: item.message };
  }
  const stored = { title: item.title, message: item.message };
  try {
    const shown = displayParams(t, locale, item.textParams); // throws on a bad date
    const base = `notifications.${textKey}`;
    const title = t(`${base}.title`, shown);
    const message = t(`${base}.message`, shown);
    // A missing argument does not throw: the translator's fallback returns the raw ICU source (web, has "{") or the key path (app).
    if (title.includes("{") || message.includes("{") || title === `${base}.title` || message === `${base}.message`) return stored;
    return { title, message };
  } catch {
    return stored;
  }
}
