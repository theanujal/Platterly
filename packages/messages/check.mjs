// The catalog check behind `npm run check:messages` (languages plan, Part B). English is the source: anything wrong in it, any key a translation
// adds that English lacks, and any translation whose ICU arguments differ from English's fails CI. A missing translation is only reported, so
// English work never waits on a translation (the English text shows instead).
import { parse, TYPE } from "@formatjs/icu-messageformat-parser";
import { LOCALES } from "./index.ts";

/** Every message as [dotted key, text]; a non-string leaf is returned as is so the caller can flag it. */
function flatten(node, prefix = "", out = new Map()) {
  for (const [key, value] of Object.entries(node ?? {})) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) flatten(value, path, out);
    else out.set(path, value);
  }
  return out;
}

// How each argument is used, so a translation that turns a plural or a number format into plain text fails too.
const KIND = { [TYPE.argument]: "", [TYPE.number]: ", number", [TYPE.date]: ", date", [TYPE.time]: ", time", [TYPE.select]: ", select", [TYPE.plural]: ", plural", [TYPE.tag]: ", tag" };

/** The arguments a parsed message uses, with their kind (`n, plural`), nested plural/select branches and tags included. */
function argumentNames(elements, names = new Set()) {
  for (const el of elements) {
    if (el.type !== TYPE.literal && el.type !== TYPE.pound && el.value !== undefined) names.add(`${el.value}${KIND[el.type] ?? ""}`);
    if (el.options) for (const option of Object.values(el.options)) argumentNames(option.value, names);
    if (el.children) argumentNames(el.children, names);
  }
  return names;
}

/**
 * @param {Record<string, unknown>} catalogs file name (without .json) → parsed JSON
 * @returns {{ errors: string[], missing: Record<string, string[]> }}
 */
export function checkCatalogs(catalogs) {
  const errors = [];
  const missing = {};
  const parsed = {};
  for (const [locale, catalog] of Object.entries(catalogs)) {
    if (!LOCALES.includes(locale)) {
      errors.push(`${locale}.json: not one of the languages (${LOCALES.join(", ")})`);
      continue;
    }
    parsed[locale] = new Map();
    for (const [key, text] of flatten(catalog)) {
      if (typeof text !== "string") {
        errors.push(`${locale}.json ${key}: not a string`);
        continue;
      }
      try {
        parsed[locale].set(key, argumentNames(parse(text)));
      } catch (error) {
        errors.push(`${locale}.json ${key}: not valid ICU (${error.message})`);
      }
    }
  }
  const en = parsed.en;
  if (!en) return { errors: [...errors, "en.json is missing: English is the source catalog"], missing };
  for (const [locale, messages] of Object.entries(parsed)) {
    if (locale === "en") continue;
    for (const [key, names] of messages) {
      const source = en.get(key);
      if (!source) {
        if (!flatten(catalogs.en).has(key)) errors.push(`${locale}.json ${key}: English has no such key`);
        continue;
      }
      const same = names.size === source.size && [...names].every((n) => source.has(n));
      if (!same) errors.push(`${locale}.json ${key}: uses {${[...names].join("}, {")}}, English uses {${[...source].join("}, {")}}`);
    }
    const gaps = [...en.keys()].filter((key) => !messages.has(key) && !flatten(catalogs[locale]).has(key));
    if (gaps.length) missing[locale] = gaps;
  }
  return { errors, missing };
}
