// Dates as the person sees them: always in a named zone, never the server's. Safe for browser code.

/** The calendar day in that zone, as YYYY-MM-DD. */
export const dayKey = (iso: string, timeZone: string): string => new Date(iso).toLocaleDateString("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });

/** 9 January 2027. */
export const longDay = (iso: string, timeZone: string | undefined): string => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone });

/** 9 Jan 2027, 1:30 am. */
export const dayAndTime = (iso: string, timeZone: string): string =>
  `${new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone })}, ${new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true, timeZone })}`;

/** "IST", "EST", "BST". Each English only knows its own region's short names, so the first one that has a name wins; a zone none of them names shows its offset ("GMT+9"). */
export function zoneName(at: Date, timeZone: string): string {
  const names = ["en-IN", "en-US", "en-GB", "en-AU"].map((locale) => new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: "short" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "");
  return names.find((name) => !/^GMT[+-]/.test(name)) ?? names[0];
}
