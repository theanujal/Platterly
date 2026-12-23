import { useMemo, type ReactNode } from "react";
import { getLocales } from "expo-localization";
import { IntlProvider } from "use-intl";
import { allowedLocales, overlay, type Locale, type Tree } from "../../../../packages/messages/index";
import en from "../../../../packages/messages/en.json";
import { useAuth, useKitchenZone } from "./auth";
import { pickLocale } from "./locale";

/**
 * The catalogs a release build ships: one per READY language besides English (none today). When a language joins READY, require its
 * file here too; `i18n.test.ts` fails until it is.
 */
export const RELEASE_CATALOGS: Partial<Record<Locale, Tree>> = {};

// Development builds get every draft. Metro folds `__DEV__` to false before it collects a release build's files, so these ~1 MB stay out of it.
const DEV_CATALOGS: Partial<Record<Locale, Tree>> = __DEV__
  ? {
      te: require("../../../../packages/messages/te.json"),
      kn: require("../../../../packages/messages/kn.json"),
      ta: require("../../../../packages/messages/ta.json"),
      ml: require("../../../../packages/messages/ml.json"),
      hi: require("../../../../packages/messages/hi.json"),
    }
  : {};

const CATALOGS: Partial<Record<Locale, Tree>> = { ...RELEASE_CATALOGS, ...DEV_CATALOGS };

/** The languages this build offers: all 6 in development, the ready ones (English alone today) in a release build, as on the web. */
export const APP_LOCALES = allowedLocales(!__DEV__);

/** `<lang>-IN` dates and numbers, unless the phone's Intl lacks them (Hermes coverage varies): then `en-IN`. */
const formatLocale = (locale: Locale) => (Intl.NumberFormat.supportedLocalesOf(`${locale}-IN`).length ? `${locale}-IN` : "en-IN");

/** The language the app shows now (languages plan, Part B, L3): the person's saved pick, else the phone's language, else English. */
export function useAppLocale(): Locale {
  const { state } = useAuth();
  return pickLocale(state.status === "signedIn" ? state.me.user.locale : null, getLocales().map((l) => l.languageCode), APP_LOCALES);
}

/**
 * Every screen's text in that language, laid over English so a key a draft lacks shows English, never a raw key. Sits inside AuthProvider.
 * Times show in the kitchen's zone, as on the web (W3 Task 6); day-only dates are stored as UTC midnight, so screens format those with timeZone "UTC".
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useAppLocale();
  const timeZone = useKitchenZone();
  const messages = useMemo(() => overlay(en as Tree, CATALOGS[locale] ?? {}), [locale]);
  return (
    <IntlProvider locale={formatLocale(locale)} messages={messages} timeZone={timeZone}>
      {children}
    </IntlProvider>
  );
}
