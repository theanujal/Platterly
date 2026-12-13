import { createTranslator } from "next-intl";
import { overlay, type Locale, type Tree } from "@platterly/messages";
import en from "../../packages/messages/en.json";
import te from "../../packages/messages/te.json";
import kn from "../../packages/messages/kn.json";
import ta from "../../packages/messages/ta.json";
import ml from "../../packages/messages/ml.json";
import hi from "../../packages/messages/hi.json";

export type Translate = { (key: string, values?: Record<string, string | number>): string; has(key: string): boolean };

const TRANSLATED: Record<Locale, Tree> = { en: {}, te: te as Tree, kn: kn as Tree, ta: ta as Tree, ml: ml as Tree, hi: hi as Tree };

/** The English text for a key no catalog could format (never a blank or a raw key, unless English lacks it too); same rule as request.ts. */
function englishFor(path: string): string {
  const found = path.split(".").reduce<string | Tree | undefined>((node, part) => (typeof node === "object" ? node[part] : undefined), en as Tree);
  return typeof found === "string" ? found : path;
}

/** A translator for code that runs outside a request (cron, triggers, the API): the locale's messages over English. Not typed per key: callers pass dynamic keys. */
export function translatorFor(locale: Locale): Translate {
  return createTranslator({
    locale,
    messages: overlay(en as Tree, TRANSLATED[locale]),
    timeZone: "Asia/Kolkata",
    getMessageFallback: ({ namespace, key }) => englishFor(namespace ? `${namespace}.${key}` : key),
  }) as unknown as Translate;
}
