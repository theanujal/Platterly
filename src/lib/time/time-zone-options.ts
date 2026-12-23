import { COUNTRIES_BY_CODE, COUNTRY_CODES, countryOf } from "@platterly/contract";

// Its own file, not timezone.ts: client components import that one, and the contract package pulls in Node's crypto.

/** The first ten choices kitchens had; their labels stay as they were. */
const LABELLED: ReadonlyMap<string, string> = new Map([
  ["Asia/Kolkata", "India (IST, UTC+5:30)"],
  ["Asia/Dubai", "Dubai (GST, UTC+4)"],
  ["Asia/Singapore", "Singapore (UTC+8)"],
  ["Asia/Colombo", "Sri Lanka (UTC+5:30)"],
  ["Asia/Kathmandu", "Nepal (UTC+5:45)"],
  ["Asia/Dhaka", "Bangladesh (UTC+6)"],
  ["Europe/London", "London (GMT/BST)"],
  ["America/New_York", "New York (ET)"],
  ["America/Los_Angeles", "Los Angeles (PT)"],
  ["Australia/Sydney", "Sydney (AET)"],
]);

/** "Chicago (UTC-6)": the offset is today's, so it follows summer time. */
function cityLabel(zone: string): string {
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts().find((p) => p.type === "timeZoneName")?.value ?? "";
  return `${zone.split("/").at(-1)?.replaceAll("_", " ")} (${offset.replace("GMT", "UTC")})`;
}

/** The kitchen's own country first, then the first ten, then the other countries; a saved zone is always there. */
export function timeZoneOptions(countryCode: string, current?: string): { value: string; label: string }[] {
  const zones = new Set([...countryOf(countryCode).timeZones, ...LABELLED.keys(), ...COUNTRY_CODES.flatMap((code) => COUNTRIES_BY_CODE[code].timeZones), ...(current ? [current] : [])]);
  return [...zones].map((value) => ({ value, label: LABELLED.get(value) ?? cityLabel(value) }));
}
