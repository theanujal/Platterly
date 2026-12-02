import { useMemo, type ReactNode } from "react";
import { getLocales } from "expo-localization";
import { IntlProvider } from "use-intl";
import { allowedLocales, overlay, type Locale, type Tree } from "../../../../packages/messages/index";
import en from "../../../../packages/messages/en.json";
import te from "../../../../packages/messages/te.json";
import kn from "../../../../packages/messages/kn.json";
import ta from "../../../../packages/messages/ta.json";
import ml from "../../../../packages/messages/ml.json";
import hi from "../../../../packages/messages/hi.json";
import { useAuth } from "./auth";
import { pickLocale } from "./locale";

// Times show in the phone's own zone; day-only order dates are stored as UTC midnight, so screens format those with timeZone "UTC".
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

const CATALOGS: Record<Locale, Tree> = { en: {}, te, kn, ta, ml, hi };

/** The languages this build offers: all 6 in development, the ready ones (English alone today) in a release build, as on the web. */
export const APP_LOCALES = allowedLocales(!__DEV__);

/** `<lang>-IN` dates and numbers, unless the phone's Intl lacks them (Hermes coverage varies): then `en-IN`. */
const formatLocale = (locale: Locale) => (Intl.NumberFormat.supportedLocalesOf(`${locale}-IN`).length ? `${locale}-IN` : "en-IN");

/** The language the app shows now (languages plan, Part B, L3): the person's saved pick, else the phone's language, else English. */
export function useAppLocale(): Locale {
  const { state } = useAuth();
  return pickLocale(state.status === "signedIn" ? state.me.user.locale : null, getLocales().map((l) => l.languageCode), APP_LOCALES);
}

/** Every screen's text in that language, laid over English so a key a draft lacks shows English, never a raw key. Sits inside AuthProvider. */
export function I18nProvider({ children }: { children: ReactNode }) {
  const locale = useAppLocale();
  const messages = useMemo(() => overlay(en as Tree, CATALOGS[locale]), [locale]);
  return (
    <IntlProvider locale={formatLocale(locale)} messages={messages} timeZone={timeZone}>
      {children}
    </IntlProvider>
  );
}
