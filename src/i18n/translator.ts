import { createTranslator } from "next-intl";
import { fallbackFrom, overlay, type Locale, type Tree } from "@platterly/messages";
import en from "../../packages/messages/en.json";
import te from "../../packages/messages/te.json";
import kn from "../../packages/messages/kn.json";
import ta from "../../packages/messages/ta.json";
import ml from "../../packages/messages/ml.json";
import hi from "../../packages/messages/hi.json";

export type Translate = { (key: string, values?: Record<string, string | number>): string; has(key: string): boolean };

const TRANSLATED: Record<Locale, Tree> = { en: {}, te: te as Tree, kn: kn as Tree, ta: ta as Tree, ml: ml as Tree, hi: hi as Tree };

// Built once per language and kept: the catalogs never change while the server runs, and a push to many people would otherwise re-merge them per person.
const BUILT = new Map<Locale, Translate>();

/** A translator for code that runs outside a request (cron, triggers, the API): the locale's messages over English. Not typed per key: callers pass dynamic keys. */
export function translatorFor(locale: Locale): Translate {
  let t = BUILT.get(locale);
  if (!t) {
    t = createTranslator({
      locale,
      messages: overlay(en as Tree, TRANSLATED[locale]),
      timeZone: "Asia/Kolkata",
      getMessageFallback: fallbackFrom(en as Tree),
    }) as unknown as Translate;
    BUILT.set(locale, t);
  }
  return t;
}
