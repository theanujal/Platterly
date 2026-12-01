import type { ReactNode } from "react";
import { IntlProvider } from "use-intl";
import en from "../../../../packages/messages/en.json";

// Times show in the phone's own zone; day-only order dates are stored as UTC midnight, so screens format those with timeZone "UTC".
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** English only for now (mobile plan, Part B: the other 5 languages arrive with the language work). */
export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale="en-IN" messages={en} timeZone={timeZone}>
      {children}
    </IntlProvider>
  );
}
