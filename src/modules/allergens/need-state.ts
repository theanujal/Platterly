import { ALLERGENS, clash, DIETS, type Allergen, type AllergenSet, type Clash, type Diet, type DishFacts, type GuestNeed } from "@platterly/contract/allergens";
import { ValidationError } from "@/lib/errors";

/** What an order's guests need and how its dishes stand against that (W6b). Client-safe, so the form and the server follow the same rules. */

export const MAX_NEEDS = 20;
export const MAX_NEED_TEXT = 200;

const unreadable = () => new ValidationError("Choose each guest need from the list and say how many guests have it.", { key: "allergens.needs.errors.unreadable" });

function readNeed(value: unknown): GuestNeed {
  if (typeof value !== "object" || value === null) throw unreadable();
  const { kind, code, text, guests, note } = value as Record<string, unknown>;
  if (!Number.isInteger(guests) || (guests as number) < 1) throw unreadable();
  const words = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  if (words(note).length > MAX_NEED_TEXT || words(text).length > MAX_NEED_TEXT) throw unreadable();
  const rest = { guests: guests as number, ...(words(note) ? { note: words(note) } : {}) };
  if (kind === "ALLERGY" && (ALLERGENS as readonly unknown[]).includes(code)) return { kind, code: code as Allergen, ...rest };
  if (kind === "DIET" && (DIETS as readonly unknown[]).includes(code)) return { kind, code: code as Diet, ...rest };
  if (kind === "OTHER" && words(text)) return { kind, text: words(text), ...rest };
  throw unreadable();
}

/** Reads the form's list or the stored column. One unreadable need refuses the whole list, because dropping it would hide an allergy. `maxGuests` null = not known. */
export function parseGuestNeeds(value: unknown, maxGuests: number | null): GuestNeed[] {
  if (!Array.isArray(value)) throw unreadable();
  if (value.length > MAX_NEEDS) throw new ValidationError(`An order can hold at most ${MAX_NEEDS} guest needs.`, { key: "allergens.needs.errors.tooMany", params: { max: MAX_NEEDS } });
  const needs = value.map(readNeed);
  if (maxGuests !== null && needs.some((n) => n.guests > maxGuests)) {
    throw new ValidationError(`A guest need can't be for more guests than the event has (${maxGuests}).`, { key: "allergens.needs.errors.tooManyGuests", params: { max: maxGuests } });
  }
  return needs;
}

/** One line of the form. `what` is "ALLERGY:PEANUT", "DIET:VEGAN", "OTHER", or "" while nothing is chosen; `text` is the note, or the need itself for OTHER. */
export type NeedRow = { what: string; guests: string; text: string };
export const EMPTY_NEED: NeedRow = { what: "", guests: "", text: "" };

export const needRows = (needs: readonly GuestNeed[]): NeedRow[] =>
  needs.map((n) => ({ what: n.kind === "OTHER" ? "OTHER" : `${n.kind}:${n.code}`, guests: String(n.guests), text: (n.kind === "OTHER" ? n.text : n.note) ?? "" }));

/** What the form posts. Only an untouched line is left out: a half-filled one is sent, so the server refuses it instead of losing it. */
export const needsField = (rows: readonly NeedRow[]): string =>
  JSON.stringify(
    rows
      .filter((r) => r.what || r.guests || r.text.trim())
      .map((r) => {
        const [kind, code] = r.what.split(":");
        return { kind, code, guests: Number(r.guests), ...(kind === "OTHER" ? { text: r.text } : { note: r.text }) };
      }),
  );

/** The posted field as data. Not JSON = null, which parseGuestNeeds refuses. */
export function needsFromField(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/** A dish or add-on as it is served. `state` null = nothing is known about it (no dish behind the line), which is never "no clash". */
export type ServedDish = { name: string; state: (DishFacts & { allergens: AllergenSet; labels: readonly Diet[]; confirmed: boolean }) | null };

/** Dish names per answer. An allergy fills the first three, a diet only `suits`, a free-text need nothing: it is shown as typed. */
export type NeedSummary = { need: GuestNeed; contains: string[]; mayContain: string[]; notConfirmed: string[]; suits: string[] };
export type DishMark = { code: Allergen; clash: Exclude<Clash, "NOT_MARKED"> };

const standing = (need: Exclude<GuestNeed, { kind: "OTHER" }>, dish: ServedDish): Clash | null => (dish.state ? clash(need, dish.state) : "NOT_CONFIRMED");

export function needSummaries(needs: readonly GuestNeed[], dishes: readonly ServedDish[]): NeedSummary[] {
  return needs.map((need) => {
    const named = (answer: Clash | null) => (need.kind === "OTHER" ? [] : [...new Set(dishes.filter((d) => standing(need, d) === answer).map((d) => d.name))]);
    if (need.kind !== "ALLERGY") return { need, contains: [], mayContain: [], notConfirmed: [], suits: need.kind === "DIET" ? named(null) : [] };
    return { need, contains: named("CONTAINS"), mayContain: named("MAY_CONTAIN"), notConfirmed: named("NOT_CONFIRMED"), suits: [] };
  });
}

/** One need in words, the same on the web, the PDF and in the app's own copy. `t` reads the `allergens` catalog. */
export function needText({ need, contains, mayContain, notConfirmed, suits }: NeedSummary, t: (key: string, values?: Record<string, string | number>) => string): { title: string; lines: string[] } {
  const name = need.kind === "OTHER" ? need.text : need.kind === "DIET" ? t(`diets.${need.code}`) : t("needs.allergy", { name: t(`names.${need.code}`) });
  const list = (key: string, names: string[]) => (names.length > 0 ? [t(`needs.${key}`, { names: names.join(", ") })] : []);
  const clashes = [...list("containsList", contains), ...list("mayContainList", mayContain), ...list("notConfirmedList", notConfirmed)];
  const lines = {
    ALLERGY: () => (clashes.length > 0 ? clashes : [t("needs.noneListed")]),
    DIET: () => [suits.length > 0 ? t("needs.suits", { diet: name, names: suits.join(", ") }) : t("needs.noneSuit", { diet: name })],
    OTHER: () => [t("needs.notCompared")],
  }[need.kind]();
  return { title: t("needs.line", { need: name, count: need.guests }) + (need.note ? ` (${need.note})` : ""), lines };
}

/** The marks beside one dish: its allergy clashes. A diet gives none, because not every dish on a buffet has to suit it. */
export function dishMarks(needs: readonly GuestNeed[], dish: ServedDish): DishMark[] {
  return needs.flatMap((need) => {
    const answer = need.kind === "ALLERGY" ? standing(need, dish) : null;
    return need.kind === "ALLERGY" && answer !== null && answer !== "NOT_MARKED" ? [{ code: need.code, clash: answer }] : [];
  });
}
